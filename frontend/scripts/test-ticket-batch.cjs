/* Real page handlers/JSX and batch helper, with controlled API timing. No server mutations. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const babel = require("../node_modules/@babel/core");
const React = require("../node_modules/react"),
  { renderToStaticMarkup } = require("../node_modules/react-dom/server");
const options = {
  babelrc: false,
  configFile: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [
    require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")
  ]
};
const file = path.resolve(__dirname, "../src/pages/Atendimentos/index.js"),
  source = fs.readFileSync(file, "utf8");
const ast = babel.parseSync(source, {
  babelrc: false,
  configFile: false,
  parserOpts: { sourceType: "module", plugins: ["jsx"] }
});
const component = ast.program.body
  .flatMap((node) => node.declarations || [])
  .find((node) => node.id?.name === "Atendimentos").init;
const declarations = component.body.body.flatMap(
  (node) => node.declarations || []
);
function handler(name, env) {
  let node = declarations.find((node) => node.id?.name === name).init;
  if (node.type === "CallExpression") node = node.arguments[0];
  return vm.runInNewContext(`(${source.slice(node.start, node.end)})`, env, {
    filename: `${name}.js`
  });
}
const helper = { exports: {} };
vm.runInNewContext(
  babel.transformFileSync(
    path.resolve(__dirname, "../src/pages/Atendimentos/ticketBatch.js"),
    options
  ).code,
  { exports: helper.exports, module: helper, Set, Promise }
);
const { runTicketBatch } = helper.exports;
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const TAB_CONFIG = [
  {
    key: "pending",
    status: "pending",
    filter: (ticket) => ticket.status === "pending" && !ticket.isGroup
  },
  {
    key: "open",
    status: "open",
    filter: (ticket) => ticket.status === "open" && !ticket.isGroup
  },
  { key: "groups", status: "group", filter: (ticket) => ticket.isGroup }
];
function environment() {
  const env = {
    TAB_CONFIG,
    ticketsListRequestRef: { current: 0 },
    unreadCountsRequestRef: { current: 0 },
    tabIndexRef: { current: 0 },
    bulkActionRef: { current: false },
    unreadCountsTimerRef: { current: null },
    runTicketBatch,
    clearTimeout,
    tickets: [],
    busy: [],
    tabIndex: 0,
    selectedTicketIds: new Set([1, 2]),
    selectedTicketRef: { current: null },
    confirmations: 0,
    buildFilterParams: () => ({}),
    applyClientFilters: (tickets) => tickets,
    setTickets: (value) => {
      env.tickets = typeof value === "function" ? value(env.tickets) : value;
    },
    setBulkActionBusy: (value) => env.busy.push(value),
    setTabIndex: (value) => {
      env.tabIndex = value;
    },
    setSelectedTicketIds: (value) => {
      env.selectedTicketIds = value;
    },
    setSelectionMode: (value) => {
      env.selectionMode = value;
    },
    setSelectedTicket: (value) => {
      env.selectedTicket = value;
    },
    user: { id: 7 },
    toastMessages: [],
    toast: {
      success: (value) => env.toastMessages.push(["success", value]),
      warning: (value) => env.toastMessages.push(["warning", value]),
      error: (value) => env.toastMessages.push(["error", value])
    },
    loadUnreadCounts: async () => {
      env.countRefreshes = (env.countRefreshes || 0) + 1;
    },
    showConfirm: async () => {
      env.confirmations++;
      return true;
    }
  };
  env.executeTicketBatch = handler("executeTicketBatch", env);
  return env;
}
async function run() {
  let running = 0,
    maxRunning = 0,
    finished = 0;
  const result = await runTicketBatch([1, 2, 3, 4, 5, 5], async (id) => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    await tick();
    running--;
    finished++;
    if (id === 2) throw new Error("controlled failure");
    return id;
  });
  assert.equal(maxRunning, 3);
  assert.equal(finished, 5);
  assert.equal(result.failed.length, 1);
  assert.equal(result.succeeded.length, 4);
  const block = deferred();
  let settled = false;
  const waiting = runTicketBatch([1, 2], async (id) => {
    if (id === 1) throw new Error("early failure");
    return block.promise;
  }).then((value) => {
    settled = true;
    return value;
  });
  await tick();
  assert.equal(
    settled,
    false,
    "A first failure cannot refresh the UI before other mutations finish"
  );
  block.resolve(2);
  await waiting;

  const env = environment(),
    requests = [];
  env.fetchTicketsApi = ({ params }) => {
    const item = deferred();
    requests.push({ ...item, params });
    return item.promise;
  };
  env.loadTickets = handler("loadTickets", env);
  const pending = env.loadTickets();
  env.tabIndexRef.current = 1;
  const open = env.loadTickets();
  requests[1].resolve({ tickets: [{ id: 10, status: "open" }] });
  await open;
  requests[0].resolve({ tickets: [{ id: 11, status: "pending" }] });
  await pending;
  assert.equal(
    env.tickets[0].id,
    10,
    "A delayed waiting-tab response cannot overwrite attending"
  );
  env.tabIndexRef.current = 0;
  const old = env.loadTickets();
  env.tabIndexRef.current = 1;
  requests[2].resolve({ tickets: [{ id: 12, status: "pending" }] });
  await old;
  assert.equal(env.tickets[0].id, 10);
  const first = env.loadTickets(),
    last = env.loadTickets();
  requests[4].resolve({ tickets: [{ id: 13, status: "open" }] });
  await last;
  requests[3].resolve({ tickets: [{ id: 14, status: "open" }] });
  await first;
  assert.equal(env.tickets[0].id, 13);
  const hold = deferred();
  const batch = env.executeTicketBatch([1], () => hold.promise);
  assert.equal(
    await env.executeTicketBatch([2], () => {
      throw new Error("Must not run twice");
    }),
    null
  );
  hold.resolve(1);
  await batch;
  assert.equal(env.busy.join(","), "true,false");

  const accept = environment();
  accept.tickets = [
    { id: 1, status: "pending", contact: { name: "One" } },
    { id: 2, status: "pending", contact: { name: "Two" } }
  ];
  accept.visibleTickets = accept.tickets;
  accept.selectedTicketRef.current = accept.tickets[0];
  accept.loadTickets = async () => {
    accept.reloads = (accept.reloads || 0) + 1;
  };
  accept.api = {
    put: async (url, body) => ({
      data: {
        id: Number(url.split("/").pop()),
        status: body.status,
        userId: body.userId,
        updatedAt: "2026-10-17T12:00:00Z"
      }
    })
  };
  accept.acceptPendingTickets = handler("acceptPendingTickets", accept);
  await accept.acceptPendingTickets([1, 2]);
  assert.equal(accept.tabIndex, 1);
  assert.equal(accept.tickets.map((ticket) => ticket.id).join(","), "1,2");
  assert(accept.tickets.every((ticket) => ticket.status === "open"));
  assert.equal(accept.tickets[0].contact.name, "One");
  assert.equal(accept.selectedTicket.status, "open");
  assert.equal(accept.countRefreshes, 1);
  assert.equal(
    accept.reloads,
    undefined,
    "Must not refetch the old tab after accepting"
  );
  assert.equal(accept.selectedTicketIds.size, 0);
  assert.equal(accept.toastMessages[0][0], "success");
  accept.visibleTickets = accept.tickets;
  await handler("handleBulkAccept", accept)();
  assert.equal(
    accept.confirmations,
    0,
    "Accept must be blocked in attending, even if invoked directly"
  );

  const partial = environment();
  partial.tickets = [
    { id: 1, status: "pending" },
    { id: 2, status: "pending" }
  ];
  partial.loadTickets = async () => {};
  partial.api = {
    put: async (url) => {
      const id = Number(url.split("/").pop());
      if (id === 2) throw new Error("offline");
      return { data: { id, status: "open", userId: 7 } };
    }
  };
  await handler("acceptPendingTickets", partial)([1, 2]);
  assert.equal(partial.tickets.length, 1);
  assert.equal(partial.tabIndex, 1);
  assert.equal(partial.toastMessages[0][0], "warning");
  const uncertain = environment();
  uncertain.tickets = [{ id: 1, status: "pending" }];
  uncertain.loadTickets = async () => {
    uncertain.reloaded = true;
  };
  uncertain.api = {
    put: async () => ({ data: { id: 1, status: "pending", userId: null } })
  };
  await handler("acceptPendingTickets", uncertain)([1]);
  assert.equal(uncertain.tabIndex, 0);
  assert(uncertain.reloaded);
  assert.equal(uncertain.toastMessages[0][0], "warning");

  const counters = environment(),
    countRequests = [];
  counters.api = {
    get: () => {
      const item = deferred();
      countRequests.push(item);
      return item.promise;
    }
  };
  counters.countTickets = (tickets) => tickets.length;
  counters.isPrivateConversation = (ticket) => !ticket.isGroup;
  counters.isGroupConversation = (ticket) => ticket.isGroup;
  counters.setUnreadCounts = (value) => {
    counters.counts = value;
  };
  const loadCounts = handler("loadUnreadCounts", counters);
  const oldCounts = loadCounts(),
    newCounts = loadCounts();
  countRequests
    .slice(4)
    .forEach((item) =>
      item.resolve({ data: { tickets: [{ id: 1 }, { id: 2 }] } })
    );
  await newCounts;
  countRequests
    .slice(0, 4)
    .forEach((item) => item.resolve({ data: { tickets: [] } }));
  await oldCounts;
  assert.equal(counters.counts.open, 2);

  let selectionBar;
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "JSXElement" &&
      node.openingElement.attributes.some(
        (attr) =>
          attr.name?.name === "className" &&
          source
            .slice(attr.value?.start || 0, attr.value?.end || 0)
            .includes("classes.selectionBar")
      )
    )
      selectionBar = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") walk(value);
    }
  };
  walk(component);
  assert(selectionBar);
  const jsx = babel.transformSync(
    `module.exports=(${source.slice(selectionBar.start, selectionBar.end)});`,
    options
  ).code;
  const toolbar = (tabIndex) => {
    const module = { exports: {} };
    vm.runInNewContext(jsx, {
      module,
      React,
      TAB_CONFIG,
      tabIndex,
      classes: { selectionBar: "bulk" },
      Button: "button",
      CheckCircleIcon: () => null,
      DoneAllIcon: () => null,
      DeleteIcon: () => null,
      bulkActionBusy: false,
      selectedTicketIds: new Set([1]),
      visibleTickets: [{ id: 1 }, { id: 2 }],
      handleBulkClose() {},
      handleBulkAccept() {},
      handleBulkDelete() {},
      setSelectionMode() {},
      setSelectedTicketIds() {}
    });
    return renderToStaticMarkup(module.exports);
  };
  assert(toolbar(0).includes("Aceitar"));
  assert(!toolbar(1).includes("Aceitar"));
  for (const label of ["Finalizar", "Excluir", "Cancelar", "Todos"])
    assert(toolbar(1).includes(label));
  const selection = environment();
  selection.visibleTickets = [{ id: 1, status: "pending" }, { id: 2, status: "open" }, { id: 3, status: "pending" }];
  selection.selectedTicketIds = new Set([1, 2, 99]);
  selection.acceptPendingTickets = async ids => { selection.acceptedIds = ids; };
  await handler("handleBulkAccept", selection)();
  assert.equal(selection.acceptedIds.join(","), "1", "Only visible pending selections can be accepted");
  await handler("handleAcceptAllPending", selection)();
  assert.equal(selection.acceptedIds.join(","), "1,3", "Accept all respects the visible pending list");
  let nextTimer = 0, countLoads = 0;
  const timers = new Map();
  const debounced = { unreadCountsTimerRef: { current: null }, bulkActionRef: { current: false }, unreadCountsLoaderRef: { current: () => { countLoads++; } }, setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; }, clearTimeout: id => timers.delete(id) };
  const scheduleCounts = handler("scheduleUnreadCountsRefresh", debounced);
  for (let index = 0; index < 100; index++) scheduleCounts();
  assert.equal(timers.size, 1); [...timers.values()][0](); assert.equal(countLoads, 1);
  debounced.bulkActionRef.current = true; scheduleCounts(); assert.equal(timers.size, 0);
  new vm.Script(babel.transformFileSync(file, options).code, {
    filename: file
  });
  console.log(
    "Ticket batch: PASS — bounded concurrency/all-settled/partial errors, duplicate-action guard, confirmed accepts and auto-navigation, late list/count response rejection, pending-only accept and preserved attending toolbar, JSX compilation."
  );
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
