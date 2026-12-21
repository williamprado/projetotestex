import { fetchPublicKnowledge } from "../../helpers/publicKnowledgeRequest";

// Crawl an explicitly submitted HTTPS root, and only the directory below it.
// The shared fetcher pins public IPv4 addresses and validates every redirect.
// These limits cap network work even when a site contains a very large link graph.
export const CRAWL_MAX_PAGES = 5;
const CRAWL_MAX_DEPTH = 2;
const CRAWL_MAX_BYTES = 5 * 1024 * 1024;
const CRAWL_MAX_CHARACTERS = 100000;
const CRAWL_TIMEOUT_MS = 12000;
const cheerio = require("cheerio");

export const resolveCrawlPageUrl = (href: string, pageUrl: string, origin: string, pathPrefix: string): string | null => {
  try {
    const target = new URL(href, pageUrl);
    if (target.protocol !== "https:" || target.origin !== origin || target.username || target.password) return null;
    target.hash = "";
    target.search = "";
    if (!target.pathname.startsWith(pathPrefix) || /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|gz|mp[34]|woff2?|ttf|ico)$/i.test(target.pathname)) return null;
    return target.toString();
  } catch { return null; }
};

export const isDisallowedByRobots = (robots: string, pathname: string, search = ""): boolean => {
  type Rule = { path: string; allow: boolean; end: boolean };
  const groups: Array<{ agents: string[]; rules: Rule[] }> = [];
  let group = { agents: [] as string[], rules: [] as Rule[] };
  let sawRule = false;
  for (const rawLine of String(robots || "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (sawRule) {
        groups.push(group);
        group = { agents: [], rules: [] };
        sawRule = false;
      }
      group.agents.push(value.toLowerCase());
    } else if ((key === "disallow" || key === "allow") && group.agents.length) {
      sawRule = true;
      if (value) group.rules.push({ path: value.endsWith("$") ? value.slice(0, -1) : value, allow: key === "allow", end: value.endsWith("$") });
    }
  }
  if (group.agents.length) groups.push(group);
  const exactGroups = groups.filter(item => item.agents.some(agent => /wa-knowledge/i.test(agent)));
  const applicable = exactGroups.length ? exactGroups : groups.filter(item => item.agents.includes("*"));
  const candidate = `${pathname}${search}`;
  const matches = applicable.flatMap(item => item.rules).filter(rule => {
    let expression = rule.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    if (rule.end) expression += "$";
    try { return new RegExp(`^${expression}${rule.end ? "$" : ""}`).test(candidate); } catch { return false; }
  });
  if (!matches.length) return false;
  const specificity = (rule: Rule) => rule.path.replace(/\*/g, "").length + (rule.end ? 1 : 0);
  const longest = Math.max(...matches.map(specificity));
  const bestMatches = matches.filter(rule => specificity(rule) === longest);
  return !bestMatches.some(rule => rule.allow);
};

export const isAllowedCrawlRedirect = (target: URL, origin: string, pathPrefix: string, robots: string): boolean =>
  target.protocol === "https:" && target.origin === origin && !target.username && !target.password &&
  (!target.port || target.port === "443") && target.pathname.startsWith(pathPrefix) &&
  !isDisallowedByRobots(robots, target.pathname, target.search);

const parsePage = (buffer: Buffer) => {
  const $ = cheerio.load(buffer.toString("utf8"));
  const title = String($("title").first().text() || "").replace(/\s+/g, " ").trim().slice(0, 200);
  $("script, style, noscript, nav, footer, header, svg, form").remove();
  const text = String($("body").text() || "").replace(/\s+/g, " ").trim();
  const links = $("a[href]").map((_index: number, element: any) => $(element).attr("href")).get() as string[];
  return { title, text, links };
};

export const extractKnowledgeSiteText = async (rawRootUrl: string, maxPagesInput = CRAWL_MAX_PAGES): Promise<string | null> => {
  let root: URL;
  try { root = new URL(rawRootUrl); } catch { return null; }
  if (root.protocol !== "https:" || root.username || root.password || root.port && root.port !== "443") return null;
  root.hash = "";
  const origin = root.origin;
  const pathPrefix = root.pathname.endsWith("/") ? root.pathname : root.pathname.slice(0, root.pathname.lastIndexOf("/") + 1) || "/";
  const maxPages = Math.max(1, Math.min(CRAWL_MAX_PAGES, Math.floor(Number(maxPagesInput) || 1)));
  const deadline = Date.now() + CRAWL_TIMEOUT_MS;
  const queue: Array<{ url: string; depth: number }> = [{ url: root.toString(), depth: 0 }];
  const queued = new Set(queue.map(item => item.url));
  const visited = new Set<string>();
  let totalBytes = 0;
  let totalChars = 0;
  const pages: string[] = [];
  let robots: string;
  try {
    const robotsUrl = new URL("/robots.txt", origin).toString();
    robots = (await fetchPublicKnowledge(robotsUrl, 64 * 1024, Math.min(2000, deadline - Date.now()), true, ["text/plain"], origin, true)).toString("utf8");
  } catch {
    // Fail closed: crawling a site without readable robots policy is not started.
    return null;
  }

  while (queue.length && visited.size < maxPages && Date.now() < deadline && totalBytes < CRAWL_MAX_BYTES && totalChars < CRAWL_MAX_CHARACTERS) {
    const current = queue.shift()!;
    const pageUrl = new URL(current.url);
    if (isDisallowedByRobots(robots, pageUrl.pathname, pageUrl.search)) continue;
    visited.add(current.url);
    let body: Buffer;
    try {
      body = await fetchPublicKnowledge(current.url, Math.min(1024 * 1024, CRAWL_MAX_BYTES - totalBytes), Math.min(3500, deadline - Date.now()), true, ["text/html", "application/xhtml+xml"], origin, false,
        target => isAllowedCrawlRedirect(target, origin, pathPrefix, robots));
    } catch {
      if (current.depth === 0) return null;
      continue;
    }
    totalBytes += body.length;
    const page = parsePage(body);
    if (page.text) {
      const block = [`Página: ${current.url}`, page.title ? `Título: ${page.title}` : "", page.text].filter(Boolean).join("\n");
      const remaining = CRAWL_MAX_CHARACTERS - totalChars;
      const bounded = block.slice(0, remaining);
      pages.push(bounded);
      totalChars += bounded.length;
    }
    if (current.depth < CRAWL_MAX_DEPTH) {
      for (const href of page.links) {
        const candidate = resolveCrawlPageUrl(String(href || ""), current.url, origin, pathPrefix);
        if (candidate && !queued.has(candidate) && !visited.has(candidate) && !isDisallowedByRobots(robots, new URL(candidate).pathname)) {
          queued.add(candidate);
          queue.push({ url: candidate, depth: current.depth + 1 });
          if (queued.size >= maxPages * 4) break;
        }
      }
    }
  }
  return pages.join("\n\n").slice(0, CRAWL_MAX_CHARACTERS) || null;
};
