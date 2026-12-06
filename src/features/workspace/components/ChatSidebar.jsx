import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import ConfirmDialog from "../../../components/ui/ConfirmDialog.jsx";
import CompletionRing from "../../../components/ui/CompletionRing.jsx";
import Icon from "../../../components/ui/Icon.jsx";
import IconButton from "../../../components/ui/IconButton.jsx";
import Menu from "../../../components/ui/Menu.jsx";
import { groupOf } from "../../../services/materials/materialTypes.js";
import { STATUS_LABEL } from "../../lectures/materialTypes.js";
import { groupChats } from "../chatLayout.js";
import { displayChatTitle } from "../../../services/notebook/cellContext.js";
import { useI18n } from "../../../i18n/i18n.js";
import { DeleteProjectDialog } from "./ProjectDialogs.jsx";
import "../projects.css";

// The chats listed under an unfolded project in the menu (the rest: on the project page).
const PROJECT_CHATS_SHOWN = 3;

/*
  The collapsible left menu of the chat-first workspace (272 px; a 64 px icon rail when
  collapsed). Top to bottom: collapse, New chat, the open chat's materials, the chats
  grouped by their last activity.

  "Materials in this chat" lists only the open chat's materials: a click opens one in the
  viewer beside the chat, × removes it from the chat after asking (the lecture itself is kept), and the
  upload button uploads new files into this chat. A small ring shows how far each material
  is (its completion_percent; none when the backend doesn't send it), and the open button
  describes itself with it ("58% complete"). Lectures already uploaded can be added
  from "Add one of your materials". Each material's ⋯ menu manages it in the library:
  Rename, and Delete from library (it then leaves every chat). A failed one can be retried.
  Each chat's ⋯ menu has Rename, Move to project… and Remove, which asks first and then deletes
  the chat and its messages (its materials are kept).

  mode:  "docked"  part of the row
         "overlay" floats over the chat with a scrim (not enough room beside the viewer)
         "phone"   floats over everything; when closed, not even the rail is shown (the
                   header's menu button opens it)

  Props:
    open, mode, onToggle          the menu itself
    onNewChat                     starts a new chat
    chatTitle                     title of the open chat ("New chat" for a new one)
    materials                     the open chat's materials (toMaterial items)
    uploads                       files being uploaded: { id, name, progress, error }
    addable                       the student's other materials (toMaterial items)
    viewerLectureId               the material open in the viewer
    onOpenMaterial(material), onRemoveMaterial(material), onUploadClick(), onAddMaterial(material)
    onRetryMaterial(material)     retries processing a failed material
    onRenameMaterial(material), onDeleteMaterial(material)   open the library dialogs
    onDismissUpload(id)
    sessions, activeId, sessionsLoading, sessionsError, onOpenChat(id), onReloadChats()
    moreChats, loadingMoreChats, onLoadMoreChats()   the chats are loaded page by page: at
                                                     the end of the list, more load as it
                                                     comes into view (or with its button)
    onRemoveChat(session)         deletes a chat after confirmation; resolves true when removed
    onMoveChat(session)           opens "Move to project" for a chat (none: not offered)
    onRenameChat(session)         opens "Rename chat" for a chat (none: not offered)
    onRemoveChatFromProject(session)  makes a project's chat a normal chat (none: not offered)
    available                     false when the server has no chat API

  Projects (a course's materials and chats together): a section above the chats. Its first row,
  "Projects", is a menu item like New chat: a link to all projects (/workspace/projects, highlighted
  with aria-current while that page is open), with + (a new project) at its end, which only opens
  the New project dialog. Under it the 3 most recently active projects. Each project is a folder: the arrow shows its chats
  (the latest 3; the project page, opened from its name, lists all of them) and "New chat" among them
  (the only one: the project row has no +) starts another chat in it — a project can have any number of chats. The project of the open chat
  or page starts unfolded. A chat in a project is listed only under its project (not in the
  Chats list); with a mouse its ⋯ (Rename, Move to project…, Remove from project, Remove)
  shows on hover. Its materials are the project's ("Materials in <project>"), so adding or
  removing one changes the project.
    projects            { recent, total } (see useProjects), or null without projects
    projectsAvailable   true when the server has projects (the collapsed rail then offers
                        "New project"; open, the + of the Projects section does)
    currentProjectId    the project open on its page, or the open chat's project
    onOpenProject(id), onNewProject()
    projectsPageOpen    true while all projects (/workspace/projects) are shown
    onOpenProjects()    called when "Projects" is clicked (before the link navigates)
    onNewProjectChat(project)   starts a new chat in the project (none: not offered)
    onRenameProject(project)    opens "Rename project" for a project (none: not offered)
    onRemoveProject(project)    deletes a project after confirmation (DeleteProjectDialog:
                                its chats are deleted, its materials stay in the library);
                                rejects with the error to show (none: not offered)
    projectName         the open chat's project name (null for a normal chat)
    showMaterials       false hides the open chat's materials (on the project pages)
*/
export default function ChatSidebar({
  open,
  mode = "docked",
  onToggle,
  onNewChat,
  chatTitle,
  materials,
  uploads = [],
  addable = [],
  viewerLectureId = null,
  onOpenMaterial,
  onRemoveMaterial,
  onUploadClick,
  onAddMaterial,
  onRetryMaterial,
  onRenameMaterial,
  onDeleteMaterial,
  onDismissUpload,
  sessions,
  activeId,
  sessionsLoading,
  sessionsError,
  onOpenChat,
  onReloadChats,
  moreChats = false,
  loadingMoreChats = false,
  onLoadMoreChats = () => {},
  onRemoveChat,
  onMoveChat = null,
  onRenameChat = null,
  onRemoveChatFromProject = null,
  available = true,
  projects = null,
  currentProjectId = null,
  onOpenProject = () => {},
  onNewProject = () => {},
  projectsPageOpen = false,
  onOpenProjects = () => {},
  onNewProjectChat = null,
  onRemoveProject = null,
  onRenameProject = null,
  projectsAvailable = false,
  projectName = null,
  showMaterials = true,
}) {
  const { t } = useI18n();
  const [removing, setRemoving] = useState(null); // the chat whose Remove is being confirmed
  const [unfolded, setUnfolded] = useState({}); // project id → shown or not (else: the current project)
  const [unlinking, setUnlinking] = useState(null); // the material whose × is being confirmed
  const [removingProject, setRemovingProject] = useState(null); // the project whose Remove is being confirmed
  const newChatRef = useRef(null);
  const scrollRef = useRef(null);
  const moreRef = useRef(null);

  // Load the next page of chats when the end of the list scrolls into view.
  useEffect(() => {
    const target = moreRef.current;
    if (!moreChats || loadingMoreChats || !target || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && onLoadMoreChats(), {
      root: scrollRef.current,
      rootMargin: "0px 0px 200px 0px",
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [moreChats, loadingMoreChats, onLoadMoreChats, sessions.length]);

  if (!open) {
    if (mode === "phone") return null;
    return (
      <nav className="cf-rail" aria-label={t("Menu")}>
        <IconButton icon="sidebar" label={t("Open menu")} onClick={onToggle} />
        <IconButton icon="plus" label={t("New chat")} onClick={onNewChat} />
        {projectsAvailable && <IconButton icon="folder" label={t("New project")} onClick={onNewProject} />}
      </nav>
    );
  }

  const isUnfolded = (id) => unfolded[id] ?? id === currentProjectId;
  const toggleProject = (id) => setUnfolded((current) => ({ ...current, [id]: !isUnfolded(id) }));

  async function confirmRemove() {
    const session = removing;
    setRemoving(null);
    // The removed row is gone, so focus moves to New chat instead of being lost.
    if (await onRemoveChat(session)) newChatRef.current?.focus();
  }

  // Chats in a project are listed under their project only.
  const groups = groupChats(sessions.filter((session) => !session.project));

  // The ⋯ of a chat (in the Chats list, or under its project).
  const chatActions = (session) => [
    ...(onRenameChat ? [{ label: t("Rename"), icon: "edit", onSelect: () => onRenameChat(session) }] : []),
    ...(onMoveChat ? [{ label: t("Move to project…"), icon: "folder", onSelect: () => onMoveChat(session) }] : []),
    ...(session.project && onRemoveChatFromProject
      ? [{ label: t("Remove from project"), icon: "arrowLeft", onSelect: () => onRemoveChatFromProject(session) }]
      : []),
    { label: t("Remove"), icon: "trash", danger: true, onSelect: () => setRemoving(session) },
  ];
  const overlay = mode !== "docked";

  return (
    <>
      {overlay && <div className="cf-scrim" aria-hidden="true" onClick={onToggle} />}
      <nav className={`cf-side ${overlay ? "cf-side--overlay" : ""}`} id="chat-menu" aria-label={t("Chats and this chat's materials")}>
        <div className="cf-side__new">
          <button ref={newChatRef} type="button" className="cf-new-chat" onClick={onNewChat}>
            <Icon name="plus" />
            {t("New chat")}
          </button>
          <IconButton icon="sidebar" label={overlay ? t("Close menu") : t("Collapse menu")} onClick={onToggle} />
        </div>

        <div className="cf-side__scroll" ref={scrollRef}>
          {showMaterials && (
          <section className="cf-materials" id="cf-materials" tabIndex={-1} aria-labelledby="cf-materials-title">
            <div className="cf-materials__head">
              <h2 id="cf-materials-title" className="cf-section-title" title={projectName ?? undefined}>
                {projectName ? t("Materials in {name}", { name: projectName }) : t("Materials in this chat")}
              </h2>
              <div className="cf-materials__actions">
                {addable.length > 0 && (
                  <Menu
                    label={t("Add one of your materials to this chat")}
                    icon="plus"
                    className="cf-materials__add"
                    items={addable.map((material) => ({
                      key: material.id,
                      label: material.name,
                      icon: groupOf(material.type)?.icon ?? "fileText",
                      onSelect: () => onAddMaterial(material),
                    }))}
                  />
                )}
                <IconButton
                  icon="upload"
                  label={t("Upload a material to this chat")}
                  className="cf-materials__upload"
                  onClick={onUploadClick}
                  disabled={!available}
                />
              </div>
            </div>
            <span className="cf-materials__chat" title={chatTitle}>
              {chatTitle}
            </span>

            {materials.length === 0 && uploads.length === 0 && (
              <button type="button" className="cf-materials__empty" onClick={onUploadClick} disabled={!available}>
                {available ? t("Upload a PDF, slides or a notebook for this chat") : t("Chats are not available on this server")}
              </button>
            )}

            <ul className="cf-materials__list" aria-label={t("Materials in this chat")}>
              {materials.map((material) => {
                const opened = viewerLectureId === material.id;
                const status = material.status && material.status !== "completed" ? STATUS_LABEL[material.status] : null;
                const ringId = typeof material.completion === "number" ? `cf-completion-${material.id}` : undefined;
                return (
                  <li key={material.id} className={`cf-material ${opened ? "cf-material--open" : ""}`}>
                    <button
                      type="button"
                      className="cf-material__open"
                      aria-label={
                        material.type === "notebook"
                          ? t("Open {name} in the notebook", { name: material.name })
                          : t("Open {name} beside the chat", { name: material.name })
                      }
                      aria-describedby={ringId}
                      aria-pressed={opened}
                      title={material.type === "notebook" ? t("Open in the notebook") : t("Open beside the chat")}
                      onClick={() => onOpenMaterial(material)}
                    >
                      <span className="cf-material__icon">
                        <Icon name={material.type === "notebook" ? "code" : groupOf(material.type)?.icon ?? "fileText"} size={16} />
                      </span>
                      <span className="cf-material__text">
                        <span className="cf-material__name">{material.name}</span>
                        <span className="cf-material__meta">
                          {material.meta}
                          {status && <span className={`cf-material__status cf-material__status--${material.status}`}> · {status}</span>}
                        </span>
                      </span>
                      {ringId && <CompletionRing id={ringId} percent={material.completion} />}
                    </button>
                    {material.status === "failed" && (
                      <IconButton
                        icon="refresh"
                        label={t("Retry processing {name}", { name: material.name })}
                        className="cf-material__remove"
                        onClick={() => onRetryMaterial(material)}
                      />
                    )}
                    {/* With a mouse these show on hover or focus, so the name gets the row's width. */}
                    <span className="cf-material__actions">
                      <Menu
                        label={t("More actions for {name}", { name: material.name })}
                        className="cf-material__more"
                        items={[
                          { label: t("Rename"), icon: "edit", onSelect: () => onRenameMaterial(material) },
                          "separator",
                          { label: t("Delete from library"), icon: "trash", danger: true, onSelect: () => onDeleteMaterial(material) },
                        ]}
                      />
                      <IconButton
                        icon="close"
                        label={t("Remove {name} from this chat", { name: material.name })}
                        className="cf-material__remove"
                        onClick={() => setUnlinking(material)}
                      />
                    </span>
                  </li>
                );
              })}
              {uploads.map((upload) => (
                <li key={upload.id} className="cf-material cf-material--upload">
                  <span className="cf-material__open" aria-label={t("Uploading {name}", { name: upload.name })}>
                    <span className="cf-material__icon">
                      <Icon name="upload" size={16} />
                    </span>
                    <span className="cf-material__text">
                      <span className="cf-material__name">{upload.name}</span>
                      {upload.error ? (
                        <span className="cf-material__meta cf-material__status--failed" role="alert">
                          {upload.error}
                        </span>
                      ) : (
                        <span className="cf-progress" role="progressbar" aria-label={t("Uploading {name}", { name: upload.name })} aria-valuenow={upload.progress} aria-valuemin={0} aria-valuemax={100}>
                          <span style={{ width: `${upload.progress}%` }} />
                        </span>
                      )}
                    </span>
                  </span>
                  {upload.error && (
                    <IconButton icon="close" label={t("Dismiss {name}", { name: upload.name })} className="cf-material__remove" onClick={() => onDismissUpload(upload.id)} />
                  )}
                </li>
              ))}
            </ul>
          </section>
          )}

          {projects && (
            <section className="cf-projects" aria-labelledby="cf-projects-title">
              {/* A menu item: the row opens all projects; its + only opens the New project dialog. */}
              <div className={`cf-projects__head ${projectsPageOpen ? "cf-projects__head--current" : ""}`}>
                <Link
                  to="/workspace/projects"
                  className="cf-projects__link"
                  aria-current={projectsPageOpen ? "page" : undefined}
                  onClick={onOpenProjects}
                >
                  <Icon name="folder" size={16} />
                  <span id="cf-projects-title">{t("Projects")}</span>
                </Link>
                <IconButton
                  icon="plus"
                  label={t("New project")}
                  className="cf-projects__new"
                  disabled={!available}
                  onClick={(event) => {
                    // Never the row's navigation.
                    event.preventDefault();
                    event.stopPropagation();
                    onNewProject();
                  }}
                />
              </div>
              {projects.recent.length === 0 ? (
                <button type="button" className="cf-project cf-project--empty" onClick={onNewProject} disabled={!available}>
                  <Icon name="folder" size={16} />
                  <span className="cf-project__name">{t("Create your first project")}</span>
                </button>
              ) : (
                <ul className="cf-projects__list" aria-label={t("Recent projects")}>
                  {projects.recent.map((project) => {
                    const current = project.id === currentProjectId;
                    const shown = isUnfolded(project.id);
                    const chatsId = `cf-project-chats-${project.id}`;
                    // Its chats among those loaded (newest first, as in the Chats list).
                    const chats = sessions.filter((session) => session.project?.id === project.id);
                    const total = Math.max(chats.length, project.chat_count ?? 0);
                    return (
                      <li key={project.id} className="cf-project-item">
                        <div className={`cf-project-row ${current ? "cf-project-row--current" : ""}`}>
                          <button
                            type="button"
                            className="cf-project__toggle"
                            aria-expanded={shown}
                            aria-controls={chatsId}
                            aria-label={shown ? t("Hide the chats in {name}", { name: project.name }) : t("Show the chats in {name}", { name: project.name })}
                            onClick={() => toggleProject(project.id)}
                          >
                            <Icon name={shown ? "chevronDown" : "chevronRight"} size={14} />
                          </button>
                          <button
                            type="button"
                            className={`cf-project ${current ? "cf-project--current" : ""}`}
                            aria-current={current ? "page" : undefined}
                            title={project.name}
                            aria-label={project.name}
                            onClick={() => onOpenProject(project.id)}
                          >
                            <Icon name="folder" size={16} />
                            <span className="cf-project__name">{project.name}</span>
                          </button>
                          {(onRemoveProject || onRenameProject) && (
                            <Menu
                              label={t("Actions for {title}", { title: project.name })}
                              className="cf-project__more"
                              items={[
                                ...(onRenameProject
                                  ? [{ label: t("Rename project"), icon: "edit", onSelect: () => onRenameProject(project) }]
                                  : []),
                                ...(onRemoveProject ? [{
                                  label: t("Remove project"),
                                  icon: "trash",
                                  danger: true,
                                  // The dialog names how many chats go; the loaded ones count too.
                                  onSelect: () => setRemovingProject({ ...project, chat_count: total }),
                                }] : []),
                              ]}
                            />
                          )}
                        </div>
                        {shown && (
                          <ul className="cf-project__chats" id={chatsId} aria-label={t("Chats in {name}", { name: project.name })}>
                            {chats.slice(0, PROJECT_CHATS_SHOWN).map((session) => {
                              const open = session.id === activeId;
                              return (
                                <li key={session.id} className={`cf-project-chat-row ${open ? "cf-project-chat-row--current" : ""}`}>
                                  <button
                                    type="button"
                                    className={`cf-project-chat ${open ? "cf-project-chat--current" : ""}`}
                                    aria-current={open ? "page" : undefined}
                                    title={displayChatTitle(session.title)}
                                    onClick={() => onOpenChat(session.id)}
                                  >
                                    <span className="cf-project__name">{displayChatTitle(session.title)}</span>
                                  </button>
                                  {/* With a mouse, ⋯ shows on hover or focus (as in the Chats list). */}
                                  <Menu
                                    label={t("Actions for {title}", { title: displayChatTitle(session.title) })}
                                    className="cf-project-chat__more"
                                    items={chatActions(session)}
                                  />
                                </li>
                              );
                            })}
                            {chats.length === 0 && <li className="cf-project-chat cf-project-chat--note">{t("No chats yet")}</li>}
                            {onNewProjectChat && (
                              <li>
                                <button
                                  type="button"
                                  className="cf-project-chat cf-project-chat--new"
                                  // Named for the project: a new chat is itself titled "New chat".
                                  aria-label={t("New chat in {name}", { name: project.name })}
                                  onClick={() => onNewProjectChat(project)}
                                >
                                  <Icon name="plus" size={14} />
                                  <span className="cf-project__name">{t("New chat")}</span>
                                </button>
                              </li>
                            )}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section className="cf-chats" aria-labelledby="cf-chats-title">
            <h2 id="cf-chats-title" className="cf-section-title cf-chats__title">
              {t("Chats")}
            </h2>
            {sessionsLoading && sessions.length === 0 ? (
              <p className="cf-chats__note" role="status">
                {t("Loading your chats…")}
              </p>
            ) : sessionsError && sessions.length === 0 ? (
              <div className="cf-chats__note" role="alert">
                <p>{sessionsError}</p>
                <button type="button" className="cf-link-button" onClick={onReloadChats}>
                  {t("Try again")}
                </button>
              </div>
            ) : groups.length === 0 ? (
              <p className="cf-chats__note">{available ? t("Your chats will be listed here.") : t("Chats are not available on this server.")}</p>
            ) : (
              groups.map((group) => (
                <div key={group.label} className="cf-chats__group">
                  <h3 className="cf-chats__label">{group.label}</h3>
                  <ul className="cf-chats__list" aria-label={group.label}>
                    {group.items.map((session) => {
                      const current = session.id === activeId;
                      return (
                        <li key={session.id} className={`cf-chat-row ${current ? "cf-chat-row--current" : ""}`}>
                          <button
                            type="button"
                            className={`cf-chat ${current ? "cf-chat--current" : ""}`}
                            aria-current={current ? "page" : undefined}
                            title={displayChatTitle(session.title)}
                            onClick={() => onOpenChat(session.id)}
                          >
                            {displayChatTitle(session.title)}
                          </button>
                          {/* Like the material rows: with a mouse, ⋯ shows on hover or focus. It never opens the chat. */}
                          <span className="cf-chat__actions" onClick={(event) => event.stopPropagation()}>
                            <Menu
                              label={t("Actions for {title}", { title: displayChatTitle(session.title) })}
                              className="cf-chat__more"
                              items={chatActions(session)}
                            />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
            {moreChats && sessions.length > 0 && (
              <button ref={moreRef} type="button" className="cf-chats__more" onClick={onLoadMoreChats} disabled={loadingMoreChats}>
                {loadingMoreChats ? t("Loading more chats…") : t("Show more chats")}
              </button>
            )}
          </section>
        </div>

        {unlinking && (
          <ConfirmDialog
            title={projectName ? t("Remove from the project?") : t("Remove from this chat?")}
            confirmLabel={t("Remove")}
            danger
            onConfirm={() => {
              const material = unlinking;
              setUnlinking(null);
              onRemoveMaterial(material);
            }}
            onCancel={() => setUnlinking(null)}
          >
            {projectName
              ? t("“{name}” will be removed from the project {project}: none of its chats answer from it any more. The file stays in your library.", {
                  name: unlinking.name,
                  project: projectName,
                })
              : t("“{name}” will be removed from this chat. The file stays in your library.", { name: unlinking.name })}
          </ConfirmDialog>
        )}
        {removing && (
          <ConfirmDialog title={t("Remove chat?")} confirmLabel={t("Remove")} danger onConfirm={confirmRemove} onCancel={() => setRemoving(null)}>
            {t("“{title}” and all its messages will be deleted. Its materials are kept.", { title: displayChatTitle(removing.title) })}
          </ConfirmDialog>
        )}
        {removingProject && (
          // Same dialog as on the project page: names its chats (deleted) and materials (kept).
          // A failed delete keeps it open with the error, and the project stays in the list.
          <DeleteProjectDialog
            project={removingProject}
            onConfirm={async () => {
              await onRemoveProject(removingProject);
              setRemovingProject(null);
            }}
            onCancel={() => setRemovingProject(null)}
          />
        )}
      </nav>
    </>
  );
}
