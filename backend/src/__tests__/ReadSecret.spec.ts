import fs from "fs";
import os from "os";
import path from "path";
import { readSecret } from "../utils/readSecret";

describe("readSecret", () => {
  const name = "VOICE_ENGINE_INTERNAL_SECRET";
  afterEach(() => { delete process.env[name]; delete process.env[`${name}_FILE`]; });
  it("fails closed when neither source is configured", () => expect(() => readSecret(name)).toThrow("not configured"));
  it("reads and trims a Docker secret file in preference to the environment", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voice-secret-")), "secret");
    fs.writeFileSync(file, "from-file\n", { mode: 0o600 });
    process.env[name] = "from-env"; process.env[`${name}_FILE`] = file;
    expect(readSecret(name)).toBe("from-file");
  });
});
