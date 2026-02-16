import { describe, expect, it } from "vitest";
import { parseIntent } from "../src/commands/terminal-assistant.js";

describe("terminal assistant intent parsing", () => {
  it("parses seed demo", () => {
    const intent = parseIntent("seed demo sqlite");
    expect(intent.type).toBe("seedDemo");
  });

  it("parses connect sqlite request", () => {
    const intent = parseIntent("connect sqlite as demo-sqlite");
    expect(intent.type).toBe("connect");
    if (intent.type === "connect") {
      expect(intent.dbType).toBe("sqlite");
      expect(intent.name).toBe("demo-sqlite");
    }
  });

  it("parses start chat request", () => {
    const intent = parseIntent("start chat with demo-sqlite");
    expect(intent.type).toBe("startChat");
    if (intent.type === "startChat") {
      expect(intent.conn).toBe("demo-sqlite");
    }
  });

  it("parses natural english chat phrasing", () => {
    const intent = parseIntent("lets chat with demo-sqlite");
    expect(intent.type).toBe("startChat");
    if (intent.type === "startChat") {
      expect(intent.conn).toBe("demo-sqlite");
    }
  });

  it("parses list dashboards request", () => {
    const intent = parseIntent("show dashboards");
    expect(intent.type).toBe("listDashboards");
  });

  it("parses open dashboard server request", () => {
    const intent = parseIntent("open dashboard server on port 7777");
    expect(intent.type).toBe("serveDashboard");
    if (intent.type === "serveDashboard") {
      expect(intent.port).toBe(7777);
    }
  });
});
