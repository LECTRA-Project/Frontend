import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, setAuthToken } from "../client.js";
import {
  deleteLecture,
  fetchLectureFile,
  getLectureContent,
  getReadingProgress,
  listAllLectures,
  listLectures,
  recordReadingProgress,
  recordReadingProgressKeepalive,
  renameLecture,
  reprocessLecture,
  uploadLecture,
} from "./lectures.js";
import { mockApi, ok } from "../../test/helpers.jsx";

const lecture = (id) => ({ id, title: `Lecture ${id}`, processing_status: "completed", content_version: 1 });

describe("lectures service", () => {
  let api;

  beforeEach(() => {
    api = mockApi();
    setAuthToken("test-token");
  });

  afterEach(() => {
    api.restore();
    setAuthToken(null);
  });

  it("lists lectures with the backend query names and an auth header", async () => {
    api.onGet("/student_profile/lectures").reply((config) => {
      expect(config.headers.Authorization).toBe("Bearer test-token");
      expect(config.params).toEqual({ page: 2, page_size: 10, search: "search", file_type: "pdf" });
      return [200, ok({ lectures: [lecture("a")], total: 1, total_pages: 1 })];
    });
    const data = await listLectures({ page: 2, pageSize: 10, search: "search", fileType: "pdf" });
    expect(data.lectures).toHaveLength(1);
  });

  it("loads every page of lectures", async () => {
    api.onGet("/student_profile/lectures").reply((config) => {
      const page = config.params.page;
      return [200, ok({ lectures: [lecture(`p${page}`)], total: 2, total_pages: 2, page })];
    });
    expect((await listAllLectures()).map((item) => item.id)).toEqual(["p1", "p2"]);
  });

  // FE-24: a failed download's JSON error arrives as a Blob; its message was lost.
  it("shows the server's message when a file download fails", async () => {
    api.onGet("/student_profile/lectures/l1/file").reply(404, new Blob([JSON.stringify({ detail: "File not found" })], { type: "application/json" }));

    const error = await fetchLectureFile("l1").catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
    expect(error.message).toBe("File not found");
  });

  // FE-23: only the first page (1000 sections) of a long lecture was shown.
  it("loads every page of a lecture's content", async () => {
    api.onGet("/student_profile/lectures/l1/content").reply((config) => {
      const { page, page_size: pageSize } = config.params;
      const section = (n) => ({ source_number: n, source_type: "cell", location: `Cell ${n}`, text: `cell ${n}` });
      const sections = page === 1 ? [section(1), section(2)] : page === 2 ? [section(3)] : [];
      return [200, ok({ sections, page, page_size: pageSize, total: 3, total_pages: 2 })];
    });

    const content = await getLectureContent("l1", { pageSize: 2 });
    expect(content.sections.map((item) => item.source_number)).toEqual([1, 2, 3]);
    expect(content.total).toBe(3);
    expect(api.history.get.map((request) => request.params.page)).toEqual([1, 2]);
  });

  it("uploads multipart form data with only the title and the file", async () => {
    api.onPost("/student_profile/upload-lecture").reply((config) => {
      expect(config.data).toBeInstanceOf(FormData);
      expect([...config.data.keys()]).toEqual(["title", "file"]);
      expect(config.data.get("title")).toBe("Search");
      expect(config.data.get("file").name).toBe("search.pdf");
      return [201, ok(lecture("new"), "Lecture uploaded successfully")];
    });
    const file = new File(["%PDF-"], "search.pdf", { type: "application/pdf" });
    await expect(uploadLecture({ file, title: "Search" })).resolves.toEqual(lecture("new"));
  });

  it("renames a lecture with a JSON body holding only the title", async () => {
    api.onPatch("/student_profile/lectures/a").reply((config) => {
      expect(config.headers["Content-Type"]).toMatch(/application\/json/);
      expect(JSON.parse(config.data)).toEqual({ title: "Week 3" });
      return [200, ok({ ...lecture("a"), title: "Week 3" })];
    });
    await expect(renameLecture("a", "Week 3")).resolves.toMatchObject({ title: "Week 3" });
  });

  it("deletes and reprocesses lectures", async () => {
    api.onDelete("/student_profile/lectures/a").reply(200, ok({ id: "a" }));
    api.onPost("/student_profile/lectures/a/reprocess").reply(202, ok({ ...lecture("a"), processing_status: "pending" }));
    await expect(deleteLecture("a")).resolves.toEqual({ id: "a" });
    await expect(reprocessLecture("a")).resolves.toMatchObject({ processing_status: "pending" });
  });

  it("turns backend errors into ApiError with the server message", async () => {
    api.onPatch("/student_profile/lectures/a").reply(422, {
      status: false,
      message: "Title must contain 1 to 255 characters",
      data: { errors: [] },
    });
    await expect(renameLecture("a", " ")).rejects.toMatchObject({
      constructor: ApiError,
      status: 422,
      message: "Title must contain 1 to 255 characters",
    });
  });

  it("reads and records the reading progress", async () => {
    const progress = { viewed_pages: [1, 2, 5], viewed: 3, total: 65, percent: 5 };
    api.onGet("/student_profile/lectures/a/progress").reply(200, ok(progress));
    api.onPost("/student_profile/lectures/a/progress").reply((config) => {
      expect(config.headers.Authorization).toBe("Bearer test-token");
      expect(JSON.parse(config.data)).toEqual({ pages: [1, 2, 5] });
      return [200, ok(progress, "Reading progress saved")];
    });
    await expect(getReadingProgress("a")).resolves.toEqual(progress);
    await expect(recordReadingProgress("a", [1, 2, 5])).resolves.toEqual(progress);
  });

  it("sends the study time with the pages, or alone", async () => {
    const bodies = [];
    api.onPost("/student_profile/lectures/a/progress").reply((config) => {
      bodies.push(JSON.parse(config.data));
      return [200, ok({ viewed_pages: [], viewed: 0, total: 65, percent: 0 })];
    });
    await recordReadingProgress("a", [1, 2], 10);
    await recordReadingProgress("a", [], 45);
    await recordReadingProgress("a", [3]);
    expect(bodies).toEqual([{ pages: [1, 2], seconds: 10 }, { pages: [], seconds: 45 }, { pages: [3] }]);
  });

  describe("keepalive progress (tab hidden or page closing)", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("posts with keepalive and the auth header", async () => {
      const progress = { viewed_pages: [7], viewed: 1, total: 65, percent: 2 };
      const fetchMock = vi.fn(async () => new Response(JSON.stringify(ok(progress)), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(recordReadingProgressKeepalive("a", [7])).resolves.toEqual(progress);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/student_profile/lectures/a/progress");
      expect(init).toMatchObject({ method: "POST", keepalive: true, body: JSON.stringify({ pages: [7] }) });
      expect(init.headers.Authorization).toBe("Bearer test-token");
    });

    it("sends the study time with keepalive too", async () => {
      const fetchMock = vi.fn(async () => new Response(JSON.stringify(ok({ viewed_pages: [], viewed: 0, total: 65, percent: 0 })), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await recordReadingProgressKeepalive("a", [], 12);
      expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ pages: [], seconds: 12 }));
    });

    it("rejects with the HTTP status when the request fails", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
      await expect(recordReadingProgressKeepalive("gone", [1])).rejects.toMatchObject({ constructor: ApiError, status: 404 });
    });
  });
});
