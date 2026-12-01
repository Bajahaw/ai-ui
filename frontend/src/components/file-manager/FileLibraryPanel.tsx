import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  ArrowDown01,
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpWideNarrow,
  Check,
  CheckSquare,
  Download,
  Eye,
  FileCode,
  FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  Files,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  Paperclip,
  Presentation,
  RefreshCw,
  ScanText,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FileThumb } from "@/components/ui/file-thumb";
import { FileTypeGlyph } from "@/components/ui/file-type-glyph";
import { DocumentBody } from "@/components/document-viewer/document-body";
import {
  SidePanel,
} from "@/components/side-panel/side-panel";
import { usePanelDismiss } from "@/components/side-panel/use-panel-dismiss";
import { useFileLibrary } from "@/hooks/useFileLibrary";
import {
  deleteFile,
  extractContent,
  fileResourceUrl,
  formatFileSize,
  getFiles,
  uploadFile,
} from "@/lib/api/files";
import type { File as ApiFile } from "@/lib/api/types";
import {
  filesFromClipboard,
  readClipboardImageFiles,
} from "@/lib/clipboard";
import {
  LIBRARY_CATEGORIES,
  LIBRARY_SORTS,
  categoryCounts,
  filterFiles,
  sortFiles,
  toDocumentPreview,
  type LibraryCategory,
  type LibrarySort,
} from "@/lib/file-library";
import { cn } from "@/lib/utils";

type Busy = "upload" | "delete" | "extract" | null;

const fileDate = (file: ApiFile) =>
  new Date(file.uploadedAt || file.createdAt).toLocaleDateString();

function downloadFile(file: ApiFile) {
  const link = document.createElement("a");
  link.href = fileResourceUrl(file.path);
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const CATEGORY_ICONS: Record<
  LibraryCategory,
  { Icon: typeof FileIcon; tone?: string }
> = {
  all: { Icon: Files },
  images: { Icon: FileImage, tone: "text-sky-600 dark:text-sky-400" },
  documents: { Icon: FileText, tone: "text-blue-600 dark:text-blue-400" },
  spreadsheets: {
    Icon: FileSpreadsheet,
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  presentations: {
    Icon: Presentation,
    tone: "text-orange-600 dark:text-orange-400",
  },
  pdfs: { Icon: FileText, tone: "text-red-600 dark:text-red-400" },
  text: { Icon: FileCode, tone: "text-teal-600 dark:text-teal-400" },
  other: { Icon: FileIcon },
};

const SORT_ICONS: Record<LibrarySort, typeof Files> = {
  recent: ArrowDownWideNarrow,
  oldest: ArrowUpWideNarrow,
  name: ArrowDownAZ,
  size: ArrowDown01,
};

function FilterItem({
  icon,
  label,
  hint,
  selected,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      onSelect={(event) => {
        // Tapping another option should refine the view, not dismiss the menu.
        event.preventDefault();
        onSelect();
      }}
      className={cn(
        "cursor-pointer gap-2.5 rounded-lg px-2 py-1.5 text-sm",
        selected && "bg-foreground/[0.06]",
      )}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && (
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/80">
          {hint}
        </span>
      )}
      <span
        className={cn(
          "flex size-3.5 shrink-0 items-center justify-center",
          !selected && "opacity-0",
        )}
      >
        <Check className="size-3.5" strokeWidth={2.5} />
      </span>
    </DropdownMenuItem>
  );
}

/** Compact filter and sort menu that mirrors the file-type glyphs. */
function LibraryFilterMenu({
  category,
  onCategory,
  sort,
  onSort,
  withTextOnly,
  onWithTextOnly,
  counts,
}: {
  category: LibraryCategory;
  onCategory: (value: LibraryCategory) => void;
  sort: LibrarySort;
  onSort: (value: LibrarySort) => void;
  withTextOnly: boolean;
  onWithTextOnly: (value: boolean) => void;
  counts: Record<LibraryCategory, number>;
}) {
  const active =
    category !== "all" || withTextOnly || sort !== LIBRARY_SORTS[0].id;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "relative size-8 shrink-0",
            active && "bg-accent text-foreground",
          )}
          title="Filter and sort"
          aria-label="Filter and sort files"
        >
          <SlidersHorizontal className="size-4" />
          {active && (
            <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        className="max-h-[min(72vh,540px)] w-64 !overflow-y-auto overscroll-contain rounded-2xl border-border/70 bg-secondary p-1.5 shadow-2xl [touch-action:pan-y]"
      >
        <p className="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground">
          File type
        </p>
        {LIBRARY_CATEGORIES.map((option) => {
          const { Icon, tone } = CATEGORY_ICONS[option.id];
          return (
            <FilterItem
              key={option.id}
              selected={category === option.id}
              icon={<Icon className={cn("size-4", tone)} />}
              label={option.label}
              hint={counts[option.id] > 0 ? String(counts[option.id]) : undefined}
              onSelect={() => onCategory(option.id)}
            />
          );
        })}

        <DropdownMenuSeparator className="my-1.5 bg-foreground/10" />
        <p className="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground">
          Sort by
        </p>
        {LIBRARY_SORTS.map((option) => {
          const Icon = SORT_ICONS[option.id];
          return (
            <FilterItem
              key={option.id}
              selected={sort === option.id}
              icon={<Icon className="size-4" />}
              label={option.label}
              onSelect={() => onSort(option.id)}
            />
          );
        })}

        <DropdownMenuSeparator className="my-1.5 bg-foreground/10" />
        <FilterItem
          selected={withTextOnly}
          icon={<ScanText className="size-4" />}
          label="Has extracted text"
          onSelect={() => onWithTextOnly(!withTextOnly)}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function FileLibraryPanel() {
  const library = useFileLibrary();
  return (
    <SidePanel
      title="File library"
      onDismiss={library.closeLibrary}
      restoreFocus={library.restoreFocus}
      wide
    >
      <FileLibraryWorkspace />
    </SidePanel>
  );
}

function FileLibraryWorkspace() {
  const library = useFileLibrary();
  const { requestDismiss, registerDismissInterceptor } = usePanelDismiss();

  const [files, setFiles] = useState<ApiFile[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<LibraryCategory>("all");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const [withTextOnly, setWithTextOnly] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load once on mount; the panel stays mounted while it is open.
  useEffect(() => {
    let cancelled = false;
    getFiles()
      .then((data) => {
        if (!cancelled) setFiles(data);
      })
      .catch(() => {
        if (!cancelled)
          setLoadError("Couldn’t load your library. Check your connection.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    setReloading(true);
    setLoadError(null);
    try {
      setFiles(await getFiles());
    } catch {
      setLoadError("Couldn’t load your library. Check your connection.");
    } finally {
      setReloading(false);
    }
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  // Escape inside an open file goes back to the library instead of closing it.
  useEffect(() => {
    registerDismissInterceptor(
      detailId
        ? () => {
            setDetailId(null);
            return true;
          }
        : null,
    );
    return () => registerDismissInterceptor(null);
  }, [detailId, registerDismissInterceptor]);

  const counts = useMemo(() => categoryCounts(files ?? []), [files]);
  const visible = useMemo(
    () =>
      filterFiles(sortFiles(files ?? [], sort), {
        category,
        query,
        withTextOnly,
      }),
    [files, sort, category, query, withTextOnly],
  );
  const allVisibleSelected =
    visible.length > 0 && visible.every((file) => selected.has(file.id));
  const detail = detailId
    ? ((files ?? []).find((file) => file.id === detailId) ?? null)
    : null;

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visible.forEach((file) => next.delete(file.id));
      else visible.forEach((file) => next.add(file.id));
      return next;
    });
  };

  const attachFiles = (toAttach: ApiFile[]) => {
    if (toAttach.length === 0) return;
    library.attach(toAttach);
    setNotice(
      `${toAttach.length} file${toAttach.length === 1 ? "" : "s"} attached`,
    );
  };

  const attachSelected = () => {
    const chosen = (files ?? []).filter((file) => selected.has(file.id));
    if (chosen.length === 0) return;
    attachFiles(chosen);
    setSelected(new Set());
  };

  const extractText = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusy("extract");
    try {
      const updated = await extractContent(ids);
      const byId = new Map(updated.map((file) => [file.id, file]));
      setFiles((prev) =>
        (prev ?? []).map((file) => byId.get(file.id) ?? file),
      );
      setNotice("Text extracted");
    } catch {
      setNotice("Couldn’t extract text from those files");
    } finally {
      setBusy(null);
    }
  };

  const uploadFiles = useCallback(
    async (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const existing = files ?? [];
      const duplicates: string[] = [];
      const toUpload: File[] = [];
      for (const candidate of list) {
        const match = existing.find(
          (file) =>
            file.name === candidate.name &&
            file.size === candidate.size &&
            Math.abs(
              new Date(file.createdAt).getTime() - candidate.lastModified,
            ) < 1000,
        );
        if (match) duplicates.push(match.id);
        else toUpload.push(candidate);
      }

      if (duplicates.length > 0) {
        setSelected((prev) => new Set([...prev, ...duplicates]));
      }
      if (toUpload.length === 0) {
        setNotice("Already in your library");
        return;
      }

      setBusy("upload");
      try {
        const uploaded = await Promise.all(toUpload.map(uploadFile));
        const stamped = uploaded.map(
          (file) =>
            ({
              ...file,
              uploadedAt: file.uploadedAt || new Date().toISOString(),
            }) as ApiFile,
        );
        setFiles((prev) => [...stamped, ...(prev ?? [])]);
        setSelected((prev) => new Set([...prev, ...stamped.map((f) => f.id)]));
        setNotice(
          `Uploaded ${stamped.length} file${stamped.length === 1 ? "" : "s"}`,
        );
      } catch {
        setNotice("Upload failed");
      } finally {
        setBusy(null);
      }
    },
    [files],
  );

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files;
    event.target.value = "";
    if (picked) void uploadFiles(picked);
  };

  const handlePaste = (event: ClipboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable='true']")) return;

    const pasted = filesFromClipboard(event.clipboardData);
    if (pasted.length > 0) {
      void uploadFiles(pasted);
      return;
    }
    void readClipboardImageFiles().then((images) => {
      if (images.length > 0) void uploadFiles(images);
    });
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (event.dataTransfer.files.length > 0)
      void uploadFiles(event.dataTransfer.files);
  };

  const performDelete = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusy("delete");
    try {
      await Promise.all(ids.map((id) => deleteFile(id)));
      setFiles((prev) => (prev ?? []).filter((file) => !ids.includes(file.id)));
      setSelected((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      if (detailId && ids.includes(detailId)) setDetailId(null);
      setNotice(`Deleted ${ids.length} file${ids.length === 1 ? "" : "s"}`);
    } catch {
      setNotice("Couldn’t delete those files");
    } finally {
      setBusy(null);
      setPendingDelete(null);
    }
  };

  const openFile = (file: ApiFile) => setDetailId(file.id);

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onPaste={handlePaste}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files"))
          event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          dragDepth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {detail ? (
        <>
          <header className="@container flex min-h-14 shrink-0 items-center gap-2 border-b px-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDetailId(null)}
              aria-label="Back to library"
              title="Back to library (Esc)"
            >
              <ArrowLeft />
            </Button>
            <FileTypeGlyph
              name={detail.name}
              mimeType={detail.type}
              variant="icon"
              className="size-5 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={detail.name}>
                {detail.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {formatFileSize(detail.size)} · {fileDate(detail)}
                {detail.content ? " · text ready" : ""}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 px-2.5"
              onClick={() => attachFiles([detail])}
              title="Attach to chat"
            >
              <Paperclip className="h-4 w-4" />
              <span className="hidden @[520px]:inline">Attach</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={() => downloadFile(detail)}
              title="Download"
              aria-label="Download file"
            >
              <Download className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={() => void extractText([detail.id])}
              disabled={Boolean(detail.content) || busy === "extract"}
              title={
                detail.content ? "Text extracted" : "Extract text"
              }
              aria-label={detail.content ? "Text extracted" : "Extract text"}
            >
              {busy === "extract" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanText className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-destructive hover:bg-destructive/5 hover:text-destructive"
              onClick={() => setPendingDelete([detail.id])}
              title="Delete"
              aria-label="Delete file"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              onClick={requestDismiss}
              aria-label="Close library"
              title="Close library (Esc)"
            >
              <X />
            </Button>
          </header>
          <DocumentBody document={toDocumentPreview(detail)} />
        </>
      ) : (
        <>
          <header className="@container flex min-h-14 shrink-0 items-center gap-2 border-b px-2.5">
            <div className="hidden min-w-0 items-center gap-2 lg:flex">
              <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
              <h2 className="truncate text-sm font-semibold">Library</h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {reloading && files ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  counts.all
                )}
              </span>
            </div>

            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1">
              <div className="relative min-w-[84px] flex-1">
                <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
                <Input
                  placeholder="Search library…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-8 w-full rounded-none border-0 border-b border-border/50 bg-transparent px-0 pr-6 pl-7 text-xs shadow-none placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:ring-0 dark:bg-transparent"
                  aria-label="Search library"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute top-1.5 right-1 flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <LibraryFilterMenu
                category={category}
                onCategory={setCategory}
                sort={sort}
                onSort={setSort}
                withTextOnly={withTextOnly}
                onWithTextOnly={setWithTextOnly}
                counts={counts}
              />

              <div className="flex shrink-0 items-center">
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("size-8", view === "grid" && "bg-accent")}
                  onClick={() => setView("grid")}
                  aria-pressed={view === "grid"}
                  aria-label="Grid view"
                  title="Grid view"
                >
                  <LayoutGrid className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn("size-8", view === "list" && "bg-accent")}
                  onClick={() => setView("list")}
                  aria-pressed={view === "list"}
                  aria-label="List view"
                  title="List view"
                >
                  <List className="size-4" />
                </Button>
              </div>

              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy === "upload"}
                title="Upload files"
                aria-label="Upload files"
              >
                {busy === "upload" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => void refresh()}
                disabled={reloading}
                title="Refresh library"
                aria-label="Refresh library"
              >
                <RefreshCw
                  className={cn("size-4", reloading && "animate-spin")}
                />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={requestDismiss}
                aria-label="Close library"
                title="Close library (Esc)"
              >
                <X className="size-4" />
              </Button>
            </div>
          </header>

          <div className="relative min-h-0 flex-1">
            <div
              data-library-scroll
              className="absolute inset-0 touch-pan-y overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]"
            >
              <div
                className={cn(
                  "p-3",
                  selected.size > 0 ? "pb-24" : "pb-6",
                )}
              >
                {loadError ? (
                  <EmptyState
                    icon={<FileIcon className="h-10 w-10 opacity-20" />}
                    title={loadError}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void refresh()}
                      >
                        <RefreshCw />
                        Try again
                      </Button>
                    }
                  />
                ) : files === null ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : visible.length === 0 ? (
                  <EmptyState
                    icon={<FileIcon className="h-10 w-10 opacity-20" />}
                    title={
                      counts.all === 0
                        ? "Your library is empty"
                        : "No files match those filters"
                    }
                    action={
                      counts.all === 0 ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Upload />
                          Upload files
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setQuery("");
                            setCategory("all");
                            setWithTextOnly(false);
                            setSort("recent");
                          }}
                        >
                          Clear filters
                        </Button>
                      )
                    }
                  />
                ) : view === "grid" ? (
                  <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
                    {visible.map((file) => (
                      <li key={file.id}>
                        <GridCard
                          file={file}
                          selected={selected.has(file.id)}
                          onToggle={() => toggleSelected(file.id)}
                          onOpen={() => openFile(file)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="flex list-none flex-col gap-1">
                    {visible.map((file) => (
                      <li key={file.id}>
                        <ListRow
                          file={file}
                          selected={selected.has(file.id)}
                          onToggle={() => toggleSelected(file.id)}
                          onOpen={() => openFile(file)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {selected.size > 0 ? (
              <div className="side-panel-selection-bar absolute inset-x-3 bottom-3 flex items-center gap-1 rounded-xl border bg-background/95 p-1.5 pl-3 shadow-lg backdrop-blur">
                <span className="mr-auto shrink-0 text-xs font-medium tabular-nums">
                  {selected.size} selected
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={() => {
                    const first = (files ?? []).find((file) =>
                      selected.has(file.id),
                    );
                    if (first) openFile(first);
                  }}
                  disabled={selected.size !== 1}
                  title={
                    selected.size === 1
                      ? "Open file"
                      : "Select one file to open"
                  }
                  aria-label="Open selected file"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={selectVisible}
                  disabled={visible.length === 0}
                  title={
                    allVisibleSelected ? "Deselect visible" : "Select visible"
                  }
                  aria-label={
                    allVisibleSelected ? "Deselect visible" : "Select visible"
                  }
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={() => void extractText(Array.from(selected))}
                  disabled={busy === "extract"}
                  title="Extract text"
                  aria-label="Extract text"
                >
                  {busy === "extract" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ScanText className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  onClick={() =>
                    (files ?? [])
                      .filter((file) => selected.has(file.id))
                      .forEach(downloadFile)
                  }
                  title="Download selected"
                  aria-label="Download selected"
                >
                  <Download className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive hover:bg-destructive/5 hover:text-destructive"
                  onClick={() => setPendingDelete(Array.from(selected))}
                  title="Delete selected"
                  aria-label="Delete selected"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  className="ml-1 h-8 gap-1"
                  onClick={attachSelected}
                >
                  <Paperclip className="h-4 w-4" />
                  Attach
                </Button>
              </div>
            ) : notice ? (
              <div
                role="status"
                className="side-panel-selection-bar pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-center rounded-xl border bg-background/95 px-3 py-2 text-xs font-medium shadow-lg backdrop-blur"
              >
                {notice}
              </div>
            ) : null}
          </div>

          {dragging && (
            <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-primary/50 bg-background/80 text-sm font-medium">
              Drop files to upload
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleFileInput}
          />
        </>
      )}

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {pendingDelete?.length === 1 ? "file" : "files"}?</DialogTitle>
            <DialogDescription>
              Deleting from the library also removes{" "}
              {pendingDelete?.length === 1 ? "it" : "them"} from any chat that
              uses {pendingDelete?.length === 1 ? "it" : "them"}. This cannot
              be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy === "delete"}
              onClick={() => pendingDelete && void performDelete(pendingDelete)}
            >
              {busy === "delete" && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  action,
}: {
  icon: ReactNode;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-muted-foreground">
      {icon}
      <p className="max-w-xs text-sm">{title}</p>
      {action}
    </div>
  );
}

function GridCard({
  file,
  selected,
  onToggle,
  onOpen,
}: {
  file: ApiFile;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <div
      onDoubleClick={onOpen}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border border-border/60 bg-muted/40 transition-colors hover:bg-muted/55",
        selected && "border-primary/60 bg-primary/5 ring-1 ring-primary/25",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        aria-label={`${selected ? "Deselect" : "Select"} ${file.name}`}
        className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
      <div className="pointer-events-none relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden">
        <FileThumb
          file={file}
          alt={file.name}
          className="transition-transform duration-200 group-hover:scale-[1.03]"
          fallback="page"
          fallbackClassName="text-5xl"
        />
        {selected && (
          <span className="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
            <Check className="size-3" strokeWidth={3} />
          </span>
        )}
        {file.content && (
          <span
            className="absolute bottom-1.5 left-1.5 rounded bg-emerald-500/85 px-1 py-0.5 text-white"
            title="Text extracted"
          >
            <ScanText className="h-3 w-2.5" />
          </span>
        )}
      </div>
      <div className="pointer-events-none relative px-2.5 pt-1.5 pb-2">
        <div className="flex items-center gap-1.5">
          <FileTypeGlyph
            name={file.name}
            mimeType={file.type}
            variant="icon"
            className="size-3.5 shrink-0"
          />
          <p className="truncate text-xs font-medium" title={file.name}>
            {file.name}
          </p>
        </div>
        <p className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
          <span className="truncate">{formatFileSize(file.size)}</span>
          <span className="shrink-0">{fileDate(file)}</span>
        </p>
      </div>
    </div>
  );
}

function ListRow({
  file,
  selected,
  onToggle,
  onOpen,
}: {
  file: ApiFile;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <div
      onDoubleClick={onOpen}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:bg-muted/60",
        selected && "border-primary/40 bg-primary/5",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        aria-label={`${selected ? "Deselect" : "Select"} ${file.name}`}
        className="absolute inset-0 z-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span className="pointer-events-none relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/50 bg-muted/40">
        <span className="pointer-events-none flex size-full items-center justify-center p-1 text-lg">
          <FileThumb
            file={file}
            alt=""
            fallback="icon"
            fallbackClassName="text-base"
          />
        </span>
        {selected && (
          <span className="absolute inset-0 flex items-center justify-center bg-primary/70 text-primary-foreground">
            <Check className="size-4" strokeWidth={3} />
          </span>
        )}
      </span>
      <div className="pointer-events-none relative min-w-0 flex-1">
        <p className="truncate text-xs font-medium" title={file.name}>
          {file.name}
        </p>
        <p className="truncate text-[10px] text-muted-foreground">
          {formatFileSize(file.size)} · {fileDate(file)}
          {file.content ? " · text ready" : ""}
        </p>
      </div>
    </div>
  );
}
