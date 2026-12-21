import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import {
  ChevronRight,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { Paper } from "../../shared/types";

const api = window.folio;
const paperMime = "application/x-folio-paper";
const folderMime = "application/x-folio-folder";
const parentOf = (path: string) =>
  path.slice(0, path.lastIndexOf("/") < 0 ? 0 : path.lastIndexOf("/"));
const nameOf = (path: string) => path.split("/").at(-1) ?? "";
const within = (path: string, parent: string) =>
  path === parent || path.startsWith(`${parent}/`);

type Action =
  | "create"
  | "renameFolder"
  | "moveFolder"
  | "removeFolder"
  | "renamePaper"
  | "movePaper"
  | "removePaper";
interface Editor {
  action: Action;
  folder?: string;
  paper?: Paper;
  name: string;
  parent: string;
}
interface Menu {
  x: number;
  y: number;
  folder?: string;
  paper?: Paper;
}
interface Props {
  papers: Paper[];
  folders: string[];
  activePaper?: string;
  selected: string;
  onSelect(folder: string): void;
  onOpen(paper: Paper): void;
  onImport(folder: string, files?: File[]): void;
  onRefresh(): Promise<void>;
  onRemovePaper(id: string): Promise<void>;
  onError(error: unknown): void;
  onDragTarget(): void;
  onInteractionChange(open: boolean): void;
}
export function LibraryPanel({
  papers,
  folders,
  activePaper,
  selected,
  onSelect,
  onOpen,
  onImport,
  onRefresh,
  onRemovePaper,
  onError,
  onDragTarget,
  onInteractionChange,
}: Props) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const interactionOpen = Boolean(menu || editor);
  useEffect(() => {
    onInteractionChange(interactionOpen);
    return () => onInteractionChange(false);
  }, [interactionOpen, onInteractionChange]);
  const normalized = query.trim().toLowerCase();
  const matchingPapers = papers.filter(
    (p) =>
      p.title.toLowerCase().includes(normalized) ||
      p.folder.toLowerCase().includes(normalized),
  );
  const visibleFolders = folders.filter(
    (path) =>
      !normalized ||
      path.toLowerCase().includes(normalized) ||
      matchingPapers.some((p) => within(p.folder, path)) ||
      folders.some(
        (f) => within(f, path) && f.toLowerCase().includes(normalized),
      ),
  );

  function toggle(folder: string) {
    setCollapsed((old) => {
      const next = new Set(old);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  }
  function expand(folder: string) {
    setCollapsed(
      (old) => new Set([...old].filter((path) => !within(folder, path))),
    );
  }
  function openMenu(event: MouseEvent, item: Omit<Menu, "x" | "y">) {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      ...item,
      x: Math.min(event.clientX, window.innerWidth - 190),
      y: Math.min(event.clientY, window.innerHeight - 205),
    });
  }
  function openEditor(action: Action, folder?: string, paper?: Paper) {
    setMenu(null);
    setEditor({
      action,
      folder,
      paper,
      name: action === "create" ? "" : (paper?.title ?? nameOf(folder ?? "")),
      parent:
        action === "create"
          ? (folder ?? "")
          : (paper?.folder ?? parentOf(folder ?? "")),
    });
  }
  async function submit() {
    if (!editor || busy) return;
    setBusy(true);
    try {
      const { action, folder, paper, name, parent } = editor;
      if (action === "create") {
        const created = await api.createFolder(parent, name);
        expand(created);
        onSelect(created);
      }
      if (action === "renameFolder" || action === "moveFolder") {
        const changed = await api.changeFolder(folder!, parent, name);
        expand(changed);
        onSelect(changed);
      }
      if (action === "movePaper") {
        await api.updatePaper(paper!.id, { folder: parent });
        expand(parent);
        onSelect(parent);
      }
      if (action === "renamePaper")
        await api.updatePaper(paper!.id, { title: name.trim() });
      if (action === "removePaper") await onRemovePaper(paper!.id);
      if (action === "removeFolder") {
        await api.removeFolder(folder!);
        if (within(selected, folder!)) onSelect(parentOf(folder!));
      }
      await onRefresh();
      setEditor(null);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function drop(event: DragEvent, target: string) {
    event.preventDefault();
    event.stopPropagation();
    setDropTarget(null);
    expand(target);
    onSelect(target);
    const paperId = event.dataTransfer.getData(paperMime),
      folderPath = event.dataTransfer.getData(folderMime);
    try {
      if (paperId) await api.updatePaper(paperId, { folder: target });
      else if (
        folderPath &&
        folderPath !== target &&
        !within(target, folderPath)
      ) {
        const moved = await api.changeFolder(
          folderPath,
          target,
          nameOf(folderPath),
        );
        expand(moved);
        onSelect(moved);
      } else if (event.dataTransfer.files.length) {
        onImport(target, Array.from(event.dataTransfer.files));
        return;
      }
      await onRefresh();
    } catch (error) {
      onError(error);
    }
  }
  function dragOver(event: DragEvent, target: string) {
    if (
      !Array.from(event.dataTransfer.types).some((type) =>
        [paperMime, folderMime, "Files"].includes(type),
      )
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    onDragTarget();
    setDropTarget(target);
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes("Files")
      ? "copy"
      : "move";
  }
  function paperRow(paper: Paper, depth: number) {
    return (
      <div
        key={paper.id}
        className={`paper-list-row ${activePaper === paper.id ? "selected" : ""}`}
        style={{ paddingLeft: 5 + depth * 13 }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(paperMime, paper.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onContextMenu={(e) => openMenu(e, { paper })}
      >
        <button onClick={() => onOpen(paper)} title={paper.title}>
          <FileText size={15} />
          <span>{paper.title}</span>
        </button>
        <button
          className="library-row-action"
          title="논문 관리"
          aria-label={`논문 관리 ${paper.title}`}
          onClick={(e) => openMenu(e, { paper })}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
    );
  }
  function folderRows(parent: string, depth: number): React.ReactNode {
    return (
      <>
        {visibleFolders
          .filter((folder) => parentOf(folder) === parent)
          .map((folder) => {
            const open = normalized || !collapsed.has(folder);
            return (
              <div key={folder} className="library-folder-group">
                <div
                  className={`library-folder-row ${selected === folder ? "folder-selected" : ""} ${dropTarget === folder ? "drop-target" : ""}`}
                  style={{ paddingLeft: depth * 13 + 4 }}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData(folderMime, folder);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => dragOver(e, folder)}
                  onDragLeave={() => setDropTarget(null)}
                  onDrop={(e) => void drop(e, folder)}
                  onContextMenu={(e) => openMenu(e, { folder })}
                >
                  <button
                    className="folder-disclosure"
                    aria-label={`${nameOf(folder)} ${open ? "접기" : "펼치기"}`}
                    onClick={() => toggle(folder)}
                  >
                    {open ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </button>
                  <button
                    className="folder-name"
                    onClick={() => {
                      onSelect(folder);
                      expand(folder);
                    }}
                    title={folder}
                  >
                    {open ? <FolderOpen size={16} /> : <Folder size={16} />}
                    <span>{nameOf(folder)}</span>
                  </button>
                  <button
                    className="library-row-action"
                    title="폴더 관리"
                    aria-label={`폴더 관리 ${nameOf(folder)}`}
                    onClick={(e) => openMenu(e, { folder })}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </div>
                {open && (
                  <>
                    {folderRows(folder, depth + 1)}
                    {matchingPapers
                      .filter((p) => p.folder === folder)
                      .map((p) => paperRow(p, depth + 1))}
                  </>
                )}
              </div>
            );
          })}
      </>
    );
  }
  const title: Record<Action, string> = {
    create: "새 폴더",
    renameFolder: "폴더 이름 변경",
    moveFolder: "폴더 이동",
    removeFolder: "폴더 삭제",
    renamePaper: "논문 이름 변경",
    movePaper: "논문 폴더 이동",
    removePaper: "논문 삭제",
  };
  const deleting =
    editor?.action === "removeFolder" || editor?.action === "removePaper";
  const moving =
    editor?.action === "moveFolder" || editor?.action === "movePaper";
  return (
    <>
      <div className="search-box">
        <Search size={15} />
        <input
          placeholder="논문 및 폴더 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="section-heading">
        <button
          className={`library-root ${selected === "" ? "folder-selected" : ""} ${dropTarget === "" ? "drop-target" : ""}`}
          onClick={() => onSelect("")}
          onDragOver={(e) => dragOver(e, "")}
          onDragLeave={() => setDropTarget(null)}
          onDrop={(e) => void drop(e, "")}
        >
          <span>
            내 논문 <small>{papers.length}</small>
          </span>
        </button>
        <div className="library-heading-actions">
          <button
            className="icon-button"
            title="새 폴더"
            aria-label="새 폴더"
            onClick={() => openEditor("create", selected)}
          >
            <FolderPlus size={16} />
          </button>
          <button
            className="icon-button"
            title="논문 추가"
            aria-label="논문 추가"
            onClick={() => onImport(selected)}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>
      {selected && (
        <div className="library-breadcrumb" title={selected}>
          저장 위치 · {selected}
        </div>
      )}
      <div className="library-items">
        {folderRows("", 0)}
        {matchingPapers.filter((p) => !p.folder).map((p) => paperRow(p, 0))}
        {!visibleFolders.length && !matchingPapers.length && (
          <div className="sidebar-empty">
            {normalized
              ? "검색 결과가 없습니다."
              : "폴더를 만들거나 PDF를 추가하세요."}
          </div>
        )}
      </div>
      {menu && (
        <>
          <div
            className="library-menu-backdrop"
            onClick={() => setMenu(null)}
          />
          <div className="library-menu" style={{ left: menu.x, top: menu.y }}>
            {menu.paper ? (
              <>
                <button
                  onClick={() =>
                    openEditor("renamePaper", undefined, menu.paper)
                  }
                >
                  이름 변경
                </button>
                <button
                  onClick={() => openEditor("movePaper", undefined, menu.paper)}
                >
                  폴더 이동
                </button>
                <button
                  className="danger-text"
                  onClick={() =>
                    openEditor("removePaper", undefined, menu.paper)
                  }
                >
                  논문 삭제
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => {
                    onImport(menu.folder!);
                    setMenu(null);
                  }}
                >
                  논문 추가
                </button>
                <button onClick={() => openEditor("create", menu.folder)}>
                  하위 폴더 만들기
                </button>
                <button onClick={() => openEditor("renameFolder", menu.folder)}>
                  이름 변경
                </button>
                <button onClick={() => openEditor("moveFolder", menu.folder)}>
                  폴더 이동
                </button>
                <button
                  className="danger-text"
                  onClick={() => openEditor("removeFolder", menu.folder)}
                >
                  폴더 삭제
                </button>
              </>
            )}
          </div>
        </>
      )}
      {editor && (
        <div
          className="modal-backdrop"
          onClick={() => !busy && setEditor(null)}
        >
          <section
            className="settings-modal compact-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2>{title[editor.action]}</h2>
              <button
                className="icon-button"
                title="닫기"
                onClick={() => setEditor(null)}
                disabled={busy}
              >
                <X size={18} />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div className="settings-content">
                {deleting ? (
                  <p className="delete-description">
                    {editor.action === "removeFolder"
                      ? `‘${nameOf(editor.folder!)}’ 폴더와 하위 폴더를 삭제하고 안에 있는 논문은 상위 폴더로 이동합니다.`
                      : `‘${editor.paper!.title}’ 논문을 라이브러리에서 삭제합니다. StarLight에 저장된 메모와 대화도 삭제됩니다.`}
                  </p>
                ) : moving ? (
                  <label>
                    이동할 폴더
                    <select
                      autoFocus
                      value={editor.parent}
                      onChange={(e) =>
                        setEditor({ ...editor, parent: e.target.value })
                      }
                    >
                      <option value="">내 논문 (최상위)</option>
                      {folders
                        .filter(
                          (folder) =>
                            editor.action !== "moveFolder" ||
                            !within(folder, editor.folder!),
                        )
                        .map((folder) => (
                          <option key={folder} value={folder}>
                            {folder}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      {editor.action === "renamePaper"
                        ? "논문 이름"
                        : "폴더 이름"}
                      <input
                        autoFocus
                        value={editor.name}
                        onChange={(e) =>
                          setEditor({ ...editor, name: e.target.value })
                        }
                        required
                      />
                    </label>
                    {editor.action === "create" && (
                      <p className="hint">
                        위치 · {editor.parent || "내 논문"}
                      </p>
                    )}
                  </>
                )}
              </div>
              <footer>
                <button
                  type="button"
                  className="outline-button library-cancel"
                  onClick={() => setEditor(null)}
                  disabled={busy}
                >
                  취소
                </button>
                <button
                  className={`primary ${deleting ? "danger-button" : ""}`}
                  disabled={busy}
                  type="submit"
                >
                  {deleting ? "삭제" : moving ? "이동" : "저장"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
