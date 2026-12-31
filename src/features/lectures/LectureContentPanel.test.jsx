import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchLectureFile, getLectureContent } from "../../api/services/lectures.js";
import LectureContentPanel from "./LectureContentPanel.jsx";
import { installFakeIntersectionObserver } from "../../test/intersectionObserver.js";

/* An uploaded image is shown as the picture only, never with the text read from it. */
vi.mock("../../api/services/lectures.js", () => ({
  fetchLectureFile: vi.fn(),
  getLectureContent: vi.fn(),
}));

const IMAGE = {
  id: "img-1",
  title: "Screenshot",
  original_filename: "Screenshot.png",
  file_type: "image/png",
  processing_status: "completed",
  source_type: "page",
  source_count: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:image");
  URL.revokeObjectURL = vi.fn();
  fetchLectureFile.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  getLectureContent.mockResolvedValue({
    sections: [{ source_type: "page", source_number: 1, location: "Page 1", text: "Account settings | Text read from the image" }],
  });
});

describe("image viewer", () => {
  it("shows the picture without the text read from it", async () => {
    render(<LectureContentPanel lecture={IMAGE} onClose={() => {}} onRetry={() => {}} />);
    expect(await screen.findByRole("img", { name: "Screenshot" })).toHaveAttribute("src", "blob:image");
    await waitFor(() => expect(fetchLectureFile).toHaveBeenCalled());
    expect(getLectureContent).not.toHaveBeenCalled();
    expect(screen.queryByText(/Text read from the image/)).not.toBeInTheDocument();
    expect(screen.queryByText("Page 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Loading content…")).not.toBeInTheDocument();
  });

  // FE-15: a failed image request left the panel empty, with no message and no way to retry.
  it("says it is loading, then shows a failed load with Try again", async () => {
    let failLoad;
    fetchLectureFile.mockReturnValueOnce(new Promise((_, reject) => (failLoad = reject)));
    render(<LectureContentPanel lecture={IMAGE} onClose={() => {}} onRetry={() => {}} />);
    expect(await screen.findByText("Loading the image…")).toBeInTheDocument();

    failLoad(Object.assign(new Error("Can't reach the server. Check your connection."), { status: null }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server. Check your connection.");
    expect(screen.queryByText("Loading the image…")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("img", { name: "Screenshot" })).toHaveAttribute("src", "blob:image");
    expect(fetchLectureFile).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/* Reading progress: which slides / cells are on screen, and the "Read 2 of 3" label. */
describe("reading progress in the content viewer", () => {
  const DECK = {
    id: "deck-1",
    title: "Game playing",
    original_filename: "game.pptx",
    file_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    processing_status: "completed",
    source_type: "slide",
    source_count: 3,
  };
  const slide = (number, extra = {}) => ({ source_type: "slide", source_number: number, location: `Slide ${number}`, text: `Slide ${number} text`, ...extra });
  let io;

  beforeEach(() => {
    io = installFakeIntersectionObserver();
    getLectureContent.mockResolvedValue({
      // Slide 2 has notes: two sections, one block, one page.
      sections: [slide(1), slide(2), slide(2, { source_label: "notes", text: "Speaker notes" }), slide(3)],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reports the slides at least half on screen by their source number", async () => {
    const onVisiblePages = vi.fn();
    const { unmount } = render(
      <LectureContentPanel lecture={DECK} onClose={() => {}} onRetry={() => {}} reading={{ progress: null, onVisiblePages }} />
    );
    await screen.findByText("Slide 3 text");

    io.show({ 1: 1, 2: 0.6, 3: 0.2 });
    expect(onVisiblePages).toHaveBeenLastCalledWith([1, 2]);
    io.show({ 1: 0.4, 3: 0.5 });
    expect(onVisiblePages).toHaveBeenLastCalledWith([2, 3]);
    // A slide taller than the viewer counts while it fills at least half of it.
    io.show({ 2: 0, 3: 0, 1: { ratio: 0.3, height: 450 } }, { rootHeight: 800 });
    expect(onVisiblePages).toHaveBeenLastCalledWith([1]);

    unmount();
    expect(onVisiblePages).toHaveBeenLastCalledWith([]);
  });

  it("shows how many slides were read in the header", async () => {
    render(
      <LectureContentPanel
        lecture={DECK}
        onClose={() => {}}
        onRetry={() => {}}
        reading={{ progress: { viewed: 2, total: 3, unit: "slide" }, onVisiblePages: vi.fn() }}
      />
    );
    const label = await screen.findByTestId("reading-progress");
    expect(label).toHaveTextContent("Read 2 of 3");
    expect(label).toHaveAttribute("title", "You have read 2 of 3 slides");
  });

  it("reports page 1 of an image once the picture is shown", async () => {
    const onVisiblePages = vi.fn();
    render(<LectureContentPanel lecture={IMAGE} onClose={() => {}} onRetry={() => {}} reading={{ progress: null, onVisiblePages }} />);
    await screen.findByRole("img", { name: "Screenshot" });
    await waitFor(() => expect(onVisiblePages).toHaveBeenLastCalledWith([1]));
  });

  it("neither tracks nor labels slides shown in the Office viewer", async () => {
    localStorage.setItem("lectra:office-viewer:v1", "allowed"); // the student agreed to the Office viewer (FE-36)
    const onVisiblePages = vi.fn();
    render(
      <LectureContentPanel
        lecture={{ ...DECK, s3_url: "https://bucket.s3.amazonaws.com/game.pptx" }}
        onClose={() => {}}
        onRetry={() => {}}
        reading={{ progress: { viewed: 1, total: 3, unit: "slide" }, onVisiblePages }}
      />
    );
    const view = screen.getByRole("region", { name: "Lecture: Game playing" });
    expect(within(view).getByTitle("Slides: Game playing")).toBeInTheDocument();
    expect(screen.queryByTestId("reading-progress")).not.toBeInTheDocument();
    expect(onVisiblePages).not.toHaveBeenCalled();
  });

  it("opens a cited slide in the Office viewer at that slide, with the banner", async () => {
    localStorage.setItem("lectra:office-viewer:v1", "allowed"); // the student agreed to the Office viewer (FE-36)
    render(
      <LectureContentPanel
        lecture={{ ...DECK, s3_url: "https://bucket.s3.amazonaws.com/game.pptx" }}
        focus={{ sourceType: "slide", sourceNumber: 3 }}
        cited
        onClose={() => {}}
        onRetry={() => {}}
      />
    );
    const view = screen.getByRole("region", { name: "Lecture: Game playing" });
    expect(within(view).getByTitle("Slides: Game playing")).toHaveAttribute(
      "src",
      `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent("https://bucket.s3.amazonaws.com/game.pptx")}&wdSlideIndex=3`
    );
    expect(within(view).getByText("Opened from a source in the answer: slide 3")).toBeInTheDocument();
    expect(getLectureContent).not.toHaveBeenCalled();
  });

  // FE-36: the Office viewer got the file's link without the student knowing.
  it("asks before the Office viewer gets the file's link, and shows the slide text if declined", async () => {
    const deck = { ...DECK, s3_url: "https://bucket.s3.amazonaws.com/game.pptx" };
    const { unmount } = render(<LectureContentPanel lecture={deck} onClose={() => {}} onRetry={() => {}} />);
    const view = screen.getByRole("region", { name: "Lecture: Game playing" });
    const choice = within(view).getByRole("group", { name: "Slide preview" });
    expect(choice).toHaveTextContent("Microsoft’s Office viewer");
    expect(within(view).queryByTitle("Slides: Game playing")).not.toBeInTheDocument();
    expect(getLectureContent).not.toHaveBeenCalled();

    fireEvent.click(within(choice).getByRole("button", { name: "Show slide text" }));
    expect(await within(view).findByText("Slide 3 text")).toBeInTheDocument();
    expect(within(view).getByText("Showing the slide text.")).toBeInTheDocument();
    expect(within(view).queryByTitle("Slides: Game playing")).not.toBeInTheDocument();
    expect(localStorage.getItem("lectra:office-viewer:v1")).toBeNull(); // asked again next time
    unmount();
  });

  it("shows the Office preview once allowed, and remembers it", async () => {
    const deck = { ...DECK, s3_url: "https://bucket.s3.amazonaws.com/game.pptx" };
    const { unmount } = render(<LectureContentPanel lecture={deck} onClose={() => {}} onRetry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Show preview" }));
    expect(screen.getByTitle("Slides: Game playing")).toHaveAttribute("src", expect.stringContaining("view.officeapps.live.com"));
    expect(getLectureContent).not.toHaveBeenCalled();
    unmount();

    render(<LectureContentPanel lecture={deck} onClose={() => {}} onRetry={() => {}} />);
    expect(screen.getByTitle("Slides: Game playing")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Slide preview" })).not.toBeInTheDocument();
  });

  it("without a slide preview, shows the slide text with a notice and keeps the cited slide in the toolbar", async () => {
    render(<LectureContentPanel lecture={DECK} focus={{ sourceType: "slide", sourceNumber: 3 }} cited onClose={() => {}} onRetry={() => {}} />);
    const view = screen.getByRole("region", { name: "Lecture: Game playing" });
    expect(within(view).getByText("Slide preview not available — showing slide text.")).toBeInTheDocument();
    await within(view).findByText("Slide 3 text");
    expect(view.querySelector(".viewer__position")).toHaveTextContent("Slide 3");

    // The last slide can't scroll to the top, so slide 2 is still the first block in view:
    // the toolbar keeps the cited slide 3 (it used to say "Slide 2").
    const body = view.querySelector(".lecture-view__body");
    body.getBoundingClientRect = () => ({ top: 0, bottom: 600 });
    const tops = { "slide-1": [-900, -400], "slide-2": [-400, 120], "slide-3": [120, 600] };
    for (const block of view.querySelectorAll("[data-source]")) {
      const [top, bottom] = tops[block.dataset.source];
      block.getBoundingClientRect = () => ({ top, bottom });
    }
    vi.stubGlobal("requestAnimationFrame", (callback) => (callback(), 1));
    fireEvent.scroll(body);
    expect(view.querySelector(".viewer__position")).toHaveTextContent("Slide 3");

    // Scrolling by the student: the toolbar follows again.
    fireEvent.wheel(body);
    fireEvent.scroll(body);
    expect(view.querySelector(".viewer__position")).toHaveTextContent("Slide 2");
  });

  it("does nothing without the reading prop (basic mode)", async () => {
    render(<LectureContentPanel lecture={DECK} onClose={() => {}} onRetry={() => {}} />);
    await screen.findByText("Slide 3 text");
    expect(io.observers.size).toBe(0);
    expect(screen.queryByTestId("reading-progress")).not.toBeInTheDocument();
  });
});
