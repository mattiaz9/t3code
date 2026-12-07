import { describe, expect, it } from "vite-plus/test";

import {
  discoveredServerLabel,
  serverUrlForPreview,
  urlForPortForward,
} from "./discoveredServerAddress";

const portless = {
  port: 4321,
  url: "https://fix-ui.myapp.test/docs?x=1",
};

describe("discovered server addresses", () => {
  it("shows a portless name and still forwards the listen port", () => {
    expect(discoveredServerLabel(portless)).toBe("fix-ui.myapp.test");
    expect(discoveredServerLabel({ port: 1355, url: "http://myapp.localhost:1355/" })).toBe(
      "myapp.localhost:1355",
    );
    expect(discoveredServerLabel({ port: 3000, url: "http://localhost:3000/docs" })).toBe(
      "localhost:3000",
    );
    expect(urlForPortForward(portless)).toBe("http://localhost:4321/docs?x=1");
    expect(urlForPortForward({ port: 3000, url: "http://localhost:3000/docs" })).toBe(
      "http://localhost:3000/docs",
    );
    expect(serverUrlForPreview(portless, true)).toBe(portless.url);
    expect(serverUrlForPreview(portless, false)).toBe("http://localhost:4321/docs?x=1");
  });
});
