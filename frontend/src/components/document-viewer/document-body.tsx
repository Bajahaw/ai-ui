import { lazy, Suspense, type ComponentType } from "react";
import { Loader2Icon } from "lucide-react";
import type { DocumentPreview } from "@/lib/document-preview";
import { ImageViewer } from "./image-viewer";
import { UnsupportedViewer } from "./unsupported-viewer";
import "./document-viewer.css";

const PdfViewer = lazy(() => import("./pdf-viewer"));
const OfficeViewer = lazy(() => import("./office-viewer"));
const TextViewer = lazy(() => import("./text-viewer"));

const renderers = {
  pdf: PdfViewer,
  docx: OfficeViewer,
  xlsx: OfficeViewer,
  pptx: OfficeViewer,
  image: ImageViewer,
  text: TextViewer,
  unsupported: UnsupportedViewer,
} satisfies Record<
  DocumentPreview["kind"],
  ComponentType<{ document: DocumentPreview }>
>;

/**
 * Renderer switch shared by the chat preview and the file library, so a file
 * looks the same wherever it is opened. Renderers fill the remaining height.
 */
export function DocumentBody({ document }: { document: DocumentPreview }) {
  const Renderer = renderers[document.kind];
  return (
    <Suspense
      fallback={
        <div
          className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          <Loader2Icon className="size-4 animate-spin" />
          Loading viewer…
        </div>
      }
    >
      <Renderer key={`${document.kind}:${document.href}`} document={document} />
    </Suspense>
  );
}
