import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import * as safeFetch from "../utils/safe-fetch";
import { ChubApiError, extractChubGalleryUrls, fetchChubAccount, fetchChubJson } from "./chub-api.service";

afterEach(() => {
  mock.restore();
});

function headersOf(call: unknown[] | undefined): Record<string, string> {
  return (call?.[1] as { headers: Record<string, string> }).headers;
}

describe("fetchChubJson", () => {
  test("sends the API key only when one is given", async () => {
    const fetch = spyOn(safeFetch, "safeFetch").mockImplementation(async () => Response.json({ ok: true }));

    await fetchChubJson("characters/a/b?full=true");
    await fetchChubJson("characters/a/b?full=true", "secret-key");

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://gateway.chub.ai/api/characters/a/b?full=true",
      "https://gateway.chub.ai/api/characters/a/b?full=true",
    ]);
    expect(headersOf(fetch.mock.calls[0])["CH-API-KEY"]).toBeUndefined();
    expect(headersOf(fetch.mock.calls[1])["CH-API-KEY"]).toBe("secret-key");
  });

  test("falls back to the second API base and reports the last status", async () => {
    const fetch = spyOn(safeFetch, "safeFetch").mockImplementation(async () => new Response(null, { status: 404 }));

    const error = await fetchChubJson("characters/a/private").catch((err) => err);

    expect(error).toBeInstanceOf(ChubApiError);
    expect(error.status).toBe(404);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://gateway.chub.ai/api/characters/a/private",
      "https://api.chub.ai/api/characters/a/private",
    ]);
  });
});

describe("fetchChubAccount", () => {
  test("returns the account a key belongs to", async () => {
    spyOn(safeFetch, "safeFetch").mockImplementation(async () => Response.json({ id: 461640, user_name: "author" }));

    expect(await fetchChubAccount("good-key")).toEqual({ username: "author" });
  });

  test("treats Chub's anonymous account as a rejected key", async () => {
    spyOn(safeFetch, "safeFetch").mockImplementation(async () => Response.json({ id: -22358, user_name: "guest" }));

    expect(await fetchChubAccount("bad-key")).toBeNull();
  });
});

describe("extractChubGalleryUrls", () => {
  test("reads gallery urls from primary_image_path entries", () => {
    const urls = extractChubGalleryUrls({
      count: 3,
      nodes: [
        { primary_image_path: "https://images.characterhub.org/gallery/a.webp" },
        { primary_image_path: "https://images.characterhub.org/gallery/b.webp" },
        { primary_image_path: "https://images.characterhub.org/gallery/a.webp" },
      ],
    });

    expect(urls).toEqual([
      "https://images.characterhub.org/gallery/a.webp",
      "https://images.characterhub.org/gallery/b.webp",
    ]);
  });

  test("ignores invalid gallery nodes", () => {
    const urls = extractChubGalleryUrls({
      nodes: [
        null,
        {},
        { primary_image_path: 42 },
        { image_path: "https://images.characterhub.org/gallery/c.webp" },
      ],
    });

    expect(urls).toEqual(["https://images.characterhub.org/gallery/c.webp"]);
  });
});
