import React, { useState, useMemo, useCallback, useEffect } from "react";
import { Icon } from "../ui/Icon";
import { ContextMenu } from "../ui/ContextMenu";
import { useStore } from "@/store";
import { s3 } from "@/lib/s3";
import { getFileType } from "@/lib/constants";
import { open } from "@tauri-apps/plugin-shell";
import type { FileItem, CtxMenuEntry, SortField } from "@/types";

export function FileExplorer() {
  const {
    files,
    filesLoading,
    filesError,
    viewMode,
    sortField,
    sortDir,
    setSort,
    searchQuery,
    selectedFiles,
    setSelectedFiles,
    toggleFileSelected,
    setPreviewFile,
    pushPath,
    setShowUpload,
    dragOver,
    setDragOver,
    addToast,
    loadFiles,
    deleteFile,
    selectedConnectionId,
    selectedBucketId,
    connections,
    refreshFiles,
  } = useStore();

  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    file: FileItem;
  } | null>(null);

  // Load files on mount and when selection changes (handles app restart)
  useEffect(() => {
    if (selectedConnectionId && selectedBucketId && files.length === 0 && !filesLoading) {
      loadFiles();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn = connections.find((c) => c.id === selectedConnectionId);

  const displayFiles = useMemo(() => {
    let list = files;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((f) => f.name.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      if (a.type === "folder" && b.type !== "folder") return -1;
      if (b.type === "folder" && a.type !== "folder") return 1;

      let cmp = 0;
      if (sortField === "name") cmp = a.name.localeCompare(b.name);
      else if (sortField === "size") cmp = a.size.localeCompare(b.size);
      else if (sortField === "modified") cmp = a.modified.localeCompare(b.modified);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [files, searchQuery, sortField, sortDir]);

  const handleDownload = useCallback(
    async (file: FileItem) => {
      if (!conn || !selectedBucketId || !file.s3Key) return;
      try {
        addToast(`Getting download link for ${file.name}…`, "info");
        const url = await s3.getPresignedUrl(conn, selectedBucketId, file.s3Key, 3600);
        await open(url);
      } catch (err) {
        addToast(`Download failed: ${String(err)}`, "error");
      }
    },
    [conn, selectedBucketId, addToast]
  );

  const handleDelete = useCallback(
    async (file: FileItem) => {
      if (!file.s3Key) return;
      try {
        await deleteFile(file.s3Key);
        addToast(`Deleted ${file.name}`, "error");
      } catch (err) {
        addToast(`Delete failed: ${String(err)}`, "error");
      }
    },
    [deleteFile, addToast]
  );

  const handleCopyUrl = useCallback(
    async (file: FileItem) => {
      if (!conn || !selectedBucketId || !file.s3Key) return;
      try {
        const url = await s3.getPresignedUrl(conn, selectedBucketId, file.s3Key, 3600);
        await navigator.clipboard.writeText(url);
        addToast("Presigned URL copied");
      } catch {
        // Fallback: copy S3 path
        await navigator.clipboard.writeText(`s3://${selectedBucketId}/${file.s3Key}`);
        addToast("S3 path copied");
      }
    },
    [conn, selectedBucketId, addToast]
  );

  const handleCopyPath = useCallback(
    async (file: FileItem) => {
      const path = file.s3Key ?? file.name;
      await navigator.clipboard.writeText(path);
      addToast("Path copied");
    },
    [addToast]
  );

  const handleFileClick = useCallback(
    (file: FileItem, e: React.MouseEvent) => {
      if (file.type === "folder") {
        pushPath(file.name);
        setSelectedFiles(new Set());
        return;
      }
      toggleFileSelected(file.id, e.metaKey || e.ctrlKey);
      setPreviewFile(file);
    },
    [pushPath, setSelectedFiles, toggleFileSelected, setPreviewFile]
  );

  const handleRightClick = useCallback(
    (e: React.MouseEvent, file: FileItem) => {
      e.preventDefault();
      setCtxMenu({ x: e.clientX, y: e.clientY, file });
      if (!selectedFiles.has(file.id)) {
        setSelectedFiles(new Set([file.id]));
      }
    },
    [selectedFiles, setSelectedFiles]
  );

  const getCtxItems = (file: FileItem): CtxMenuEntry[] => {
    const items: CtxMenuEntry[] = [];
    if (file.type === "file") {
      items.push({
        label: "Download",
        icon: "download",
        action: () => handleDownload(file),
      });
      items.push({
        label: "Copy Presigned URL",
        icon: "link",
        action: () => handleCopyUrl(file),
      });
    }
    items.push({
      label: "Copy Path",
      icon: "copy",
      action: () => handleCopyPath(file),
    });
    items.push("---");
    items.push({
      label: "Delete",
      icon: "trash",
      action: () => handleDelete(file),
      danger: true,
    });
    return items;
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };
  const handleDragLeave = () => setDragOver(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    setShowUpload(true);
  };

  // No bucket selected
  if (!selectedBucketId) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 40,
        }}
      >
        <div
          style={{
            width: 80,
            height: 80,
            borderRadius: 20,
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="bucket" size={32} color="var(--t-lo)" />
        </div>
        <div style={{ textAlign: "center" }}>
          <p
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: "var(--t-hi)",
              fontFamily: "Plus Jakarta Sans",
              marginBottom: 6,
            }}
          >
            No bucket selected
          </p>
          <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
            Select a bucket from the sidebar to start browsing.
          </p>
        </div>
      </div>
    );
  }

  // Loading state
  if (filesLoading) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            border: "3px solid var(--glass-2)",
            borderTop: "3px solid var(--accent)",
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
        <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
          Loading objects…
        </p>
      </div>
    );
  }

  // Error state
  if (filesError) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 40,
        }}
      >
        <div
          style={{
            width: 80,
            height: 80,
            borderRadius: 20,
            background: "rgba(220,60,60,0.08)",
            border: "1px solid rgba(220,60,60,0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="x" size={32} color="var(--red)" />
        </div>
        <div style={{ textAlign: "center" }}>
          <p
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: "var(--t-hi)",
              fontFamily: "Plus Jakarta Sans",
              marginBottom: 6,
            }}
          >
            Failed to load objects
          </p>
          <p
            style={{
              fontSize: 12,
              color: "var(--t-mid)",
              fontFamily: "DM Mono",
              maxWidth: 400,
              lineHeight: 1.6,
            }}
          >
            {filesError}
          </p>
        </div>
        <button
          onClick={refreshFiles}
          style={{
            padding: "8px 18px",
            background: "var(--accent-faint)",
            border: "1px solid var(--accent-border)",
            borderRadius: 8,
            cursor: "pointer",
            color: "var(--t-hi)",
            fontSize: 13,
            fontWeight: 600,
            fontFamily: "Plus Jakarta Sans",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Icon name="refresh" size={13} color="var(--accent)" />
          Retry
        </button>
      </div>
    );
  }

  if (displayFiles.length === 0) {
    return (
      <EmptyState
        hasSearch={!!searchQuery}
        onUpload={() => setShowUpload(true)}
        onClearSearch={() => useStore.getState().setSearchQuery("")}
      />
    );
  }

  return (
    <div
      data-tour="explorer"
      style={{
        flex: 1,
        overflow: "hidden",
        position: "relative",
        display: "flex",
        flexDirection: "column",
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag overlay */}
      {dragOver && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 200,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(6,6,15,0.75)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
          }}
        >
          <div
            className="animate-glow"
            style={{
              width: 140,
              height: 140,
              borderRadius: "50%",
              border: "2px dashed var(--accent-border)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              background: "var(--accent-faint)",
            }}
          >
            <Icon name="upload" size={40} color="var(--accent)" />
          </div>
          <p
            style={{
              marginTop: 20,
              fontSize: 16,
              fontWeight: 600,
              color: "var(--t-hi)",
              fontFamily: "Plus Jakarta Sans",
            }}
          >
            Drop to Upload
          </p>
        </div>
      )}

      {viewMode === "list" ? (
        <ListView
          files={displayFiles}
          selectedFiles={selectedFiles}
          sortField={sortField}
          sortDir={sortDir}
          onSort={setSort}
          onFileClick={handleFileClick}
          onRightClick={handleRightClick}
          onDownload={handleDownload}
          onCopyUrl={handleCopyUrl}
        />
      ) : (
        <GridView
          files={displayFiles}
          selectedFiles={selectedFiles}
          onFileClick={handleFileClick}
          onRightClick={handleRightClick}
        />
      )}

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={getCtxItems(ctxMenu.file)}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}

/* ─── List View ──────────────────────────────────────────────────── */

function ListView({
  files,
  selectedFiles,
  sortField,
  sortDir,
  onSort,
  onFileClick,
  onRightClick,
  onDownload,
  onCopyUrl,
}: {
  files: FileItem[];
  selectedFiles: Set<string>;
  sortField: SortField;
  sortDir: "asc" | "desc";
  onSort: (f: SortField) => void;
  onFileClick: (file: FileItem, e: React.MouseEvent) => void;
  onRightClick: (e: React.MouseEvent, file: FileItem) => void;
  onDownload: (file: FileItem) => void;
  onCopyUrl: (file: FileItem) => void;
}) {
  return (
    <div style={{ flex: 1, overflow: "auto" }}>
      {/* Header */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr 100px 120px 80px",
          gap: 8,
          padding: "0 16px",
          height: 36,
          alignItems: "center",
          borderBottom: "1px solid var(--glass-border)",
          position: "sticky",
          top: 0,
          background: "rgba(6,6,15,0.6)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          zIndex: 10,
        }}
      >
        <div style={{ width: 28 }} />
        {(["name", "size", "modified"] as SortField[]).map((field) => (
          <button
            key={field}
            onClick={() => onSort(field)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: sortField === field ? "var(--t-hi)" : "var(--t-lo)",
              fontSize: 11,
              fontFamily: "Plus Jakarta Sans",
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: 0,
              textAlign: field === "name" ? "left" : "right",
            }}
          >
            {field === "name" ? "Name" : field === "size" ? "Size" : "Modified"}
            {sortField === field && (
              <Icon
                name={sortDir === "asc" ? "arrowUp" : "arrowDown"}
                size={10}
                color="var(--accent)"
              />
            )}
          </button>
        ))}
        <div />
      </div>

      {/* Rows */}
      <div>
        {files.map((file, i) => (
          <FileRow
            key={file.id}
            file={file}
            selected={selectedFiles.has(file.id)}
            index={i}
            onClick={(e) => onFileClick(file, e)}
            onContextMenu={(e) => onRightClick(e, file)}
            onDownload={() => onDownload(file)}
            onCopyUrl={() => onCopyUrl(file)}
          />
        ))}
      </div>
    </div>
  );
}

function FileRow({
  file,
  selected,
  index,
  onClick,
  onContextMenu,
  onDownload,
  onCopyUrl,
}: {
  file: FileItem;
  selected: boolean;
  index: number;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDownload: () => void;
  onCopyUrl: () => void;
}) {
  const [hov, setHov] = useState(false);
  const ft = file.type === "file" ? getFileType(file.ext) : null;

  return (
    <div
      className="animate-fade-up"
      style={{
        display: "grid",
        gridTemplateColumns: "auto 1fr 100px 120px 80px",
        gap: 8,
        padding: "0 16px",
        height: 40,
        alignItems: "center",
        background: selected
          ? "var(--accent-faint)"
          : hov
          ? "var(--glass-1)"
          : "transparent",
        borderBottom: "1px solid var(--glass-border)",
        cursor: "pointer",
        transition: "background 120ms",
        animationDelay: `${Math.min(index * 20, 200)}ms`,
      }}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      {/* Icon */}
      <div style={{ width: 28, display: "flex", justifyContent: "center" }}>
        {file.type === "folder" ? (
          <Icon name="folder" size={16} color="var(--amber)" />
        ) : ft ? (
          <span style={{ fontSize: 14, lineHeight: 1, color: ft.color }}>
            {ft.icon}
          </span>
        ) : (
          <Icon name="layers" size={16} color="var(--t-lo)" />
        )}
      </div>

      {/* Name */}
      <div
        style={{
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <span
          style={{
            fontSize: 13,
            color: "var(--t-hi)",
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 500,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {file.name}
        </span>
        {file.type === "folder" && (
          <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
            prefix
          </span>
        )}
      </div>

      {/* Size */}
      <div style={{ textAlign: "right" }}>
        <span style={{ fontSize: 12, color: "var(--t-mid)", fontFamily: "DM Mono" }}>
          {file.size}
        </span>
      </div>

      {/* Modified */}
      <div style={{ textAlign: "right" }}>
        <span style={{ fontSize: 12, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
          {file.modified}
        </span>
      </div>

      {/* Actions (hover) */}
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: 4,
          opacity: hov || selected ? 1 : 0,
          transition: "opacity 150ms",
        }}
      >
        {file.type === "file" && (
          <>
            <ActionBtn icon="download" title="Download" onClick={onDownload} />
            <ActionBtn icon="link" title="Copy presigned URL" onClick={onCopyUrl} />
          </>
        )}
      </div>
    </div>
  );
}

function ActionBtn({
  icon,
  title,
  onClick,
}: {
  icon: string;
  title: string;
  onClick: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: hov ? "var(--glass-2)" : "var(--glass-1)",
        border: "1px solid var(--glass-border)",
        borderRadius: 5,
        padding: "3px 5px",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
      }}
    >
      <Icon
        name={icon as Parameters<typeof Icon>[0]["name"]}
        size={11}
        color="var(--t-mid)"
      />
    </button>
  );
}

/* ─── Grid View ──────────────────────────────────────────────────── */

function GridView({
  files,
  selectedFiles,
  onFileClick,
  onRightClick,
}: {
  files: FileItem[];
  selectedFiles: Set<string>;
  onFileClick: (file: FileItem, e: React.MouseEvent) => void;
  onRightClick: (e: React.MouseEvent, file: FileItem) => void;
}) {
  return (
    <div
      style={{
        flex: 1,
        overflow: "auto",
        padding: 16,
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
        gap: 10,
        alignContent: "start",
      }}
    >
      {files.map((file, i) => (
        <GridCard
          key={file.id}
          file={file}
          selected={selectedFiles.has(file.id)}
          index={i}
          onClick={(e) => onFileClick(file, e)}
          onContextMenu={(e) => onRightClick(e, file)}
        />
      ))}
    </div>
  );
}

function GridCard({
  file,
  selected,
  index,
  onClick,
  onContextMenu,
}: {
  file: FileItem;
  selected: boolean;
  index: number;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const [hov, setHov] = useState(false);
  const ft = file.type === "file" ? getFileType(file.ext) : null;

  return (
    <div
      className="animate-scale-in"
      style={{
        background: selected
          ? "var(--accent-faint)"
          : hov
          ? "var(--glass-2)"
          : "var(--glass-1)",
        border: `1px solid ${
          selected
            ? "var(--accent-border)"
            : hov
            ? "var(--glass-border-hi)"
            : "var(--glass-border)"
        }`,
        borderRadius: 12,
        padding: "14px 12px",
        cursor: "pointer",
        transition: "all 150ms var(--ease)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        textAlign: "center",
        animationDelay: `${Math.min(index * 15, 200)}ms`,
      }}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      <div style={{ fontSize: 28, lineHeight: 1 }}>
        {file.type === "folder" ? (
          <Icon name="folder" size={32} color="var(--amber)" />
        ) : ft ? (
          <span style={{ color: ft.color }}>{ft.icon}</span>
        ) : (
          <Icon name="layers" size={28} color="var(--t-lo)" />
        )}
      </div>
      <span
        style={{
          fontSize: 11,
          color: "var(--t-hi)",
          fontFamily: "Plus Jakarta Sans",
          fontWeight: 500,
          lineHeight: 1.3,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
          wordBreak: "break-all",
        }}
      >
        {file.name}
      </span>
      <span style={{ fontSize: 10, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
        {file.type === "folder" ? "prefix" : file.size}
      </span>
    </div>
  );
}

/* ─── Empty State ────────────────────────────────────────────────── */

function EmptyState({
  hasSearch,
  onUpload,
  onClearSearch,
}: {
  hasSearch: boolean;
  onUpload: () => void;
  onClearSearch: () => void;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: 40,
      }}
    >
      <div
        style={{
          width: 80,
          height: 80,
          borderRadius: 20,
          background: "var(--glass-1)",
          border: "1px solid var(--glass-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={hasSearch ? "search" : "bucket"} size={32} color="var(--t-lo)" />
      </div>
      <div style={{ textAlign: "center" }}>
        <p
          style={{
            fontSize: 16,
            fontWeight: 600,
            color: "var(--t-hi)",
            fontFamily: "Plus Jakarta Sans",
            marginBottom: 6,
          }}
        >
          {hasSearch ? "No results found" : "Bucket is empty"}
        </p>
        <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
          {hasSearch
            ? "Try a different search term"
            : "Upload your first file to get started"}
        </p>
      </div>
      {hasSearch ? (
        <button
          onClick={onClearSearch}
          style={{
            padding: "8px 18px",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 8,
            cursor: "pointer",
            color: "var(--t-mid)",
            fontSize: 13,
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Clear search
        </button>
      ) : (
        <button
          onClick={onUpload}
          style={{
            padding: "10px 24px",
            background: "var(--accent-faint)",
            border: "1px solid var(--accent-border)",
            borderRadius: 10,
            cursor: "pointer",
            color: "var(--t-hi)",
            fontSize: 13,
            fontWeight: 600,
            fontFamily: "Plus Jakarta Sans",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon name="upload" size={14} color="var(--accent)" />
          Upload files
        </button>
      )}
    </div>
  );
}
