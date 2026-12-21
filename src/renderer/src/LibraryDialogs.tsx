import { useState } from "react";
import { Check, FileText, Folder, Library, X } from "lucide-react";
import type { Paper } from "../../shared/types";

interface FolderListProps {
  folders: string[];
  selected: string;
  onSelect(folder: string): void;
  disabled?: boolean;
}

export function LibraryFolderList({
  folders,
  selected,
  onSelect,
  disabled,
}: FolderListProps) {
  return (
    <div className="save-folder-list">
      {["", ...folders].map((folder) => (
        <button
          key={folder}
          type="button"
          className={`save-folder-row ${folder === selected ? "selected" : ""}`}
          aria-label={folder || "라이브러리"}
          aria-pressed={folder === selected}
          style={{
            paddingLeft:
              12 + (folder ? (folder.split("/").length - 1) * 16 + 14 : 0),
          }}
          disabled={disabled}
          title={folder || "라이브러리"}
          onClick={() => onSelect(folder)}
        >
          {folder ? <Folder size={17} /> : <Library size={17} />}
          <span>{folder ? folder.split("/").at(-1) : "라이브러리"}</span>
          {folder === selected && <Check size={17} />}
        </button>
      ))}
    </div>
  );
}

interface OpenDialogProps {
  papers: Paper[];
  folders: string[];
  openTabs: string[];
  onOpen(paper: Paper): void;
  onClose(): void;
}

export function LibraryOpenDialog({
  papers,
  folders,
  openTabs,
  onOpen,
  onClose,
}: OpenDialogProps) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const normalized = query.trim().toLocaleLowerCase();
  const matches = papers.filter(
    (paper) =>
      (!folder ||
        paper.folder === folder ||
        paper.folder.startsWith(`${folder}/`)) &&
      `${paper.title} ${paper.folder}`.toLocaleLowerCase().includes(normalized),
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="settings-modal tab-picker"
        role="dialog"
        aria-modal="true"
        aria-label="라이브러리에서 논문 열기"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <header>
          <h2>라이브러리에서 논문 열기</h2>
          <button className="icon-button" aria-label="닫기" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        <div className="settings-content">
          <label>
            논문 검색
            <input
              autoFocus
              aria-label="라이브러리 논문 검색"
              placeholder="논문 이름 또는 폴더 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="tab-picker-browser">
            <LibraryFolderList
              folders={folders}
              selected={folder}
              onSelect={setFolder}
            />
            <div className="tab-picker-list">
              {matches.map((paper) => (
                <button
                  key={paper.id}
                  className="tab-picker-paper"
                  onClick={() => onOpen(paper)}
                  title={paper.title}
                >
                  <FileText size={17} />
                  <span>
                    <strong>{paper.title}</strong>
                    {paper.folder && <small>{paper.folder}</small>}
                  </span>
                  {openTabs.includes(paper.id) && (
                    <span className="tab-picker-status">열림</span>
                  )}
                </button>
              ))}
              {!matches.length && (
                <p>
                  {!papers.length
                    ? "라이브러리에 저장된 논문이 없습니다."
                    : normalized
                      ? "검색 결과가 없습니다."
                      : "이 폴더에 저장된 논문이 없습니다."}
                </p>
              )}
            </div>
          </div>
        </div>
        <footer>
          <button className="outline-button library-cancel" onClick={onClose}>
            취소
          </button>
        </footer>
      </section>
    </div>
  );
}
