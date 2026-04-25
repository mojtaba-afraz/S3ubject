import React, { useRef, useState } from "react";
import { Icon } from "./ui/Icon";
import { useStore } from "@/store";

export function Toolbar() {
  const {
    screen,
    viewMode,
    setViewMode,
    searchQuery,
    setSearchQuery,
    setShowUpload,
    setShowCommandPalette,
    setShowShortcuts,
    setShowTweaks,
    showTweaks,
    selectedConnectionId,
    selectedBucketId,
    setShowCreateBucket,
    setShowNewFolder,
    path,
    popPath,
    connections,
    currentBuckets,
  } = useStore();

  const searchRef = useRef<HTMLInputElement>(null);

  const conn = connections.find((c) => c.id === selectedConnectionId);
  const buckets = currentBuckets();
  const bucket = buckets.find((b) => b.id === selectedBucketId);

  return (
    <div
      data-tour="toolbar"
      className="drag-region"
      style={{
        height: 52,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "0 16px",
        background: "var(--glass-0)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)",
        borderBottom: "1px solid var(--glass-border)",
      }}
    >
      {/* Traffic lights spacer */}
      <div className="traffic-lights-spacer no-drag" />

      {/* Breadcrumb */}
      <div
        className="no-drag"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          flex: 1,
          overflow: "hidden",
          minWidth: 0,
        }}
      >
        {screen === "explorer" && conn && bucket ? (
          <>
            <span style={{ fontSize: 12, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
              {conn.name}
            </span>
            <Icon name="chevronR" size={12} color="var(--t-faint)" />
            <span style={{ fontSize: 12, color: "var(--t-mid)", fontFamily: "DM Mono" }}>
              {bucket.name}
            </span>
            {path.map((seg, i) => (
              <React.Fragment key={i}>
                <Icon name="chevronR" size={12} color="var(--t-faint)" />
                <button
                  onClick={popPath}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    fontSize: 12,
                    color:
                      i === path.length - 1 ? "var(--t-hi)" : "var(--t-mid)",
                    fontFamily: "DM Mono",
                    padding: 0,
                  }}
                >
                  {seg}
                </button>
              </React.Fragment>
            ))}
            {path.length > 0 && (
              <button
                onClick={popPath}
                title="Go up"
                style={{
                  marginLeft: 4,
                  background: "var(--glass-1)",
                  border: "1px solid var(--glass-border)",
                  borderRadius: 6,
                  cursor: "pointer",
                  padding: "3px 6px",
                  color: "var(--t-mid)",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <Icon name="arrowUp" size={11} />
              </button>
            )}
          </>
        ) : (
          <span
            style={{
              fontFamily: "Syne",
              fontSize: 15,
              fontWeight: 700,
              color: "var(--t-hi)",
              letterSpacing: "-0.01em",
            }}
          >
            {screen === "connections"
              ? "Connections"
              : screen === "account"
              ? "Account"
              : "Explorer"}
          </span>
        )}
      </div>

      {/* Search */}
      <div className="no-drag" style={{ position: "relative", width: 220 }}>
        <Icon
          name="search"
          size={13}
          color="var(--t-lo)"
          style={{
            position: "absolute",
            left: 10,
            top: "50%",
            transform: "translateY(-50%)",
          }}
        />
        <input
          ref={searchRef}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search…"
          style={{
            width: "100%",
            padding: "7px 48px 7px 32px",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 8,
            color: "var(--t-hi)",
            fontSize: 12,
            fontFamily: "Plus Jakarta Sans",
            outline: "none",
          }}
        />
        <button
          onClick={() => setShowCommandPalette(true)}
          style={{
            position: "absolute",
            right: 6,
            top: "50%",
            transform: "translateY(-50%)",
            background: "var(--glass-2)",
            border: "1px solid var(--glass-border)",
            borderRadius: 4,
            padding: "2px 5px",
            cursor: "pointer",
            color: "var(--t-lo)",
            fontSize: 10,
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          ⌘K
        </button>
      </div>

      {/* View toggle (explorer only) */}
      {screen === "explorer" && (
        <div
          className="no-drag"
          style={{
            display: "flex",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          {(["list", "grid"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              style={{
                padding: "6px 9px",
                background: viewMode === mode ? "var(--glass-3)" : "transparent",
                border: "none",
                cursor: "pointer",
                color: viewMode === mode ? "var(--t-hi)" : "var(--t-mid)",
                display: "flex",
                alignItems: "center",
                transition: "all 150ms",
              }}
            >
              <Icon name={mode} size={14} />
            </button>
          ))}
        </div>
      )}

      {/* New Bucket button — visible when a connection is active */}
      {screen === "explorer" && selectedConnectionId && (
        <ToolbarAction
          icon="bucket"
          label="New Bucket"
          onClick={() => setShowCreateBucket(true)}
        />
      )}

      {/* New Folder button — visible when inside a bucket */}
      {screen === "explorer" && selectedBucketId && (
        <ToolbarAction
          icon="folder"
          label="New Folder"
          onClick={() => setShowNewFolder(true)}
        />
      )}

      {/* Upload button */}
      {screen === "explorer" && (
        <button
          className="no-drag"
          onClick={() => setShowUpload(true)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 14px",
            background: "var(--accent-faint)",
            border: "1px solid var(--accent-border)",
            borderRadius: 8,
            cursor: "pointer",
            color: "var(--t-hi)",
            fontSize: 12,
            fontWeight: 600,
            fontFamily: "Plus Jakarta Sans",
            transition: "all 150ms",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = "var(--accent)";
            (e.currentTarget as HTMLElement).style.boxShadow =
              "var(--accent-glow)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background =
              "var(--accent-faint)";
            (e.currentTarget as HTMLElement).style.boxShadow = "none";
          }}
        >
          <Icon name="upload" size={13} />
          Upload
        </button>
      )}

      {/* Shortcuts hint */}
      <button
        className="no-drag"
        onClick={() => setShowShortcuts(true)}
        style={{
          background: "var(--glass-1)",
          border: "1px solid var(--glass-border)",
          borderRadius: 6,
          padding: "5px 8px",
          cursor: "pointer",
          color: "var(--t-lo)",
          fontSize: 11,
          fontFamily: "Plus Jakarta Sans",
          display: "flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        <span>⌘/</span>
      </button>

      {/* Tweaks */}
      <button
        className="no-drag"
        onClick={() => setShowTweaks(!showTweaks)}
        style={{
          background: showTweaks ? "var(--accent-faint)" : "var(--glass-1)",
          border: showTweaks
            ? "1px solid var(--accent-border)"
            : "1px solid var(--glass-border)",
          borderRadius: 6,
          padding: "5px 7px",
          cursor: "pointer",
          color: showTweaks ? "var(--accent)" : "var(--t-lo)",
          display: "flex",
          alignItems: "center",
          transition: "all 150ms",
        }}
      >
        <Icon name="settings" size={13} />
      </button>
    </div>
  );
}

function ToolbarAction({
  icon,
  label,
  onClick,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  onClick: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      className="no-drag"
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "6px 11px",
        background: hov ? "var(--glass-2)" : "var(--glass-1)",
        border: "1px solid var(--glass-border)",
        borderRadius: 8,
        cursor: "pointer",
        color: hov ? "var(--t-hi)" : "var(--t-mid)",
        fontSize: 12,
        fontWeight: 600,
        fontFamily: "Plus Jakarta Sans",
        transition: "all 150ms var(--ease)",
      }}
    >
      <Icon name={icon} size={13} color={hov ? "var(--accent)" : "var(--t-lo)"} />
      {label}
    </button>
  );
}
