import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import MaterialViewerPanel from "./MaterialViewerPanel.jsx";

/* The Markdown notes viewer beside the chat. */
describe("notes viewer", () => {
  // FE-27: the workspace passes a new material object on every update; each one re-read the file.
  it("reads the file once, not again when the workspace re-renders", async () => {
    const file = new File(["# Week 1\n\nNotes"], "notes.md", { type: "text/markdown" });
    const read = vi.spyOn(file, "text");
    const material = () => ({ name: "notes.md", type: "notes", size: file.size, file, url: "blob:notes" });

    const { rerender } = render(<MaterialViewerPanel material={material()} onCollapse={() => {}} />);
    expect(await screen.findByRole("heading", { name: "Week 1" })).toBeInTheDocument();
    rerender(<MaterialViewerPanel material={material()} onCollapse={() => {}} />);
    rerender(<MaterialViewerPanel material={material()} onCollapse={() => {}} />);

    expect(read).toHaveBeenCalledTimes(1);
  });
});
