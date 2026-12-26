import { useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";

import Button from "../../../components/ui/Button.jsx";
import Icon from "../../../components/ui/Icon.jsx";
import IconButton from "../../../components/ui/IconButton.jsx";
import Menu from "../../../components/ui/Menu.jsx";
import { listProjects, PROJECTS_PAGE_SIZE } from "../../../api/services/projects.js";
import { dateLocale, useI18n } from "../../../i18n/i18n.js";
import { DeleteProjectDialog, ProjectNameDialog } from "../components/ProjectDialogs.jsx";
import useDocumentTitle from "../../../components/useDocumentTitle.js";
import { relativeActivity } from "../projectText.js";
import "../projects.css";

// How the cards can be ordered: the latest activity first (as the server lists them), or by name.
const SORTS = ["active", "name"];

/*
  All projects (/workspace/projects), opened from "Projects" in the menu: a large title with
  search, sort and "New project" on the right, and the projects as cards in a grid (2 columns,
  1 on narrow screens). Each card shows the project's name, its last activity ("22 hours ago",
  "yesterday", "17 Nov") and how many chats and materials it has; a click opens it. Its ⋯
  (shown on hover or focus) has Rename and Delete, the same dialogs as on the project page.

  - Every page of the list is loaded (PROJECTS_PAGE_SIZE at a time, one after the other), so
    search and sort cover all projects. The server has no search or sort of its own.
  - Search filters the cards by name as you type; Escape clears and closes it.
  - Sort: "Last active" (default, newest first) or "Name (A–Z)".
*/
export default function ProjectsPage() {
  const { projectsView } = useOutletContext();
  const { t } = useI18n();
  useDocumentTitle(t("Projects"));
  const { version = 0, onOpenProject, onNewProject, onRename, onDelete } = projectsView;
  const [projects, setProjects] = useState(null); // every project loaded so far (null: loading)
  const [loadingMore, setLoadingMore] = useState(false); // later pages still loading
  const [error, setError] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("active");
  const [renaming, setRenaming] = useState(null); // the project in the "Rename project" dialog
  const [deleting, setDeleting] = useState(null); // the project in the "Delete project?" dialog
  const searchRef = useRef(null);
  const searchButtonRef = useRef(null);

  // All pages, one after the other; the cards show as soon as the first page is in.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      let all = [];
      try {
        for (let page = 1; ; page += 1) {
          const found = await listProjects({ page, pageSize: PROJECTS_PAGE_SIZE, signal });
          if (signal.aborted) return;
          const seen = new Set(all.map((project) => project.id));
          all = [...all, ...found.projects.filter((project) => !seen.has(project.id))];
          const more = page < (found.total_pages ?? 1) && found.projects.length > 0;
          setProjects(all);
          setLoadingMore(more);
          setError(null);
          if (!more) break;
        }
      } catch (err) {
        if (signal.aborted || err?.name === "CanceledError") return;
        setLoadingMore(false);
        setError(err.message || t("Your projects could not be loaded."));
      }
    })();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const shown = useMemo(() => {
    if (!projects) return [];
    const needle = query.trim().toLocaleLowerCase();
    const found = needle ? projects.filter((project) => project.name.toLocaleLowerCase().includes(needle)) : [...projects];
    if (sort === "name") {
      const collator = new Intl.Collator(dateLocale("en"), { sensitivity: "base", numeric: true });
      return found.sort((a, b) => collator.compare(a.name, b.name));
    }
    const time = (project) => new Date(project.updated_at).getTime() || 0;
    return found.sort((a, b) => time(b) - time(a));
  }, [projects, query, sort]);

  function closeSearch() {
    setQuery("");
    setSearchOpen(false);
    searchButtonRef.current?.focus();
  }

  const sortLabel = (id) => (id === "name" ? t("Name (A–Z)") : t("Last active"));
  const counts = (project) =>
    `${project.chat_count === 1 ? t("1 chat") : t("{count} chats", { count: project.chat_count ?? 0 })} · ${
      project.material_count === 1 ? t("1 material") : t("{count} materials", { count: project.material_count ?? 0 })
    }`;

  return (
    <section className="project projects" aria-labelledby="projects-title">
      <div className="project__scroll projects__scroll">
        <header className="projects__head">
          <h1 id="projects-title" className="projects__title">
            {t("Projects")}
          </h1>
          <div className="projects__tools">
            {searchOpen && (
              <input
                ref={searchRef}
                type="search"
                className="field__input projects__search"
                aria-label={t("Search projects")}
                placeholder={t("Search projects…")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeSearch();
                  }
                }}
              />
            )}
            <IconButton
              ref={searchButtonRef}
              icon={searchOpen ? "close" : "search"}
              label={searchOpen ? t("Close search") : t("Search projects")}
              aria-expanded={searchOpen}
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            />
            <Menu
              label={t("Sort projects: {order}", { order: sortLabel(sort) })}
              icon="sort"
              className="projects__sort"
              items={SORTS.map((id) => ({
                key: id,
                label: sortLabel(id),
                // The chosen order is ticked.
                icon: id === sort ? "check" : "blank",
                onSelect: () => setSort(id),
              }))}
            />
            <Button variant="primary" size="sm" icon="plus" onClick={onNewProject}>
              {t("New project")}
            </Button>
          </div>
        </header>

        {error && (
          <p className="project__error" role="alert">
            {error}
          </p>
        )}
        {!projects ? (
          !error && (
            <p className="project__note" role="status">
              {t("Loading your projects…")}
            </p>
          )
        ) : projects.length === 0 ? (
          <div className="chat__empty projects__empty">
            <h2 className="chat__empty-title">{t("No projects yet")}</h2>
            <p className="chat__empty-text">
              {t("A project keeps a course’s materials and chats together. Every chat in it answers from the project’s materials.")}
            </p>
            <Button variant="primary" icon="plus" onClick={onNewProject}>
              {t("New project")}
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <div className="project__note projects__no-match" role="status">
            <p>{t("No projects match “{query}”.", { query: query.trim() })}</p>
            <button type="button" className="cf-link-button" onClick={closeSearch}>
              {t("Clear search")}
            </button>
          </div>
        ) : (
          <ul className="projects__grid" aria-label={t("Projects")}>
            {shown.map((project) => (
              <li key={project.id} className="projects__card">
                <button type="button" className="projects__open" onClick={() => onOpenProject(project.id)}>
                  <span className="projects__icon" aria-hidden="true">
                    <Icon name="folder" size={18} />
                  </span>
                  <span className="projects__text">
                    <span className="projects__name">{project.name}</span>
                    <time className="projects__activity" dateTime={project.updated_at}>
                      {relativeActivity(project.updated_at)}
                    </time>
                    <span className="projects__meta">{counts(project)}</span>
                  </span>
                </button>
                {/* With a mouse, ⋯ shows on hover or focus (always on touch screens). */}
                <Menu
                  label={t("More actions for {name}", { name: project.name })}
                  className="projects__more"
                  items={[
                    { label: t("Rename project"), icon: "edit", onSelect: () => setRenaming(project) },
                    { label: t("Delete project"), icon: "trash", danger: true, onSelect: () => setDeleting(project) },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
        {loadingMore && (
          <p className="project__note" role="status">
            {t("Loading more projects…")}
          </p>
        )}
      </div>

      {renaming && (
        <ProjectNameDialog
          project={renaming}
          onSave={async (name) => {
            // The list is read again (projectsView.version changes).
            await onRename(renaming, name);
            setRenaming(null);
          }}
          onCancel={() => setRenaming(null)}
        />
      )}
      {deleting && (
        // Names its chats (deleted) and materials (kept); a failed delete keeps it open with the error.
        <DeleteProjectDialog
          project={deleting}
          onConfirm={async () => {
            await onDelete(deleting);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
