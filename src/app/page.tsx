import { getPublicDemoClientConfig } from "@/infra/public-demo-config";
import { Note2PdfWorkspace } from "@/modules/workspace/note2pdf-workspace";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const publicDemo = getPublicDemoClientConfig();
  return <Note2PdfWorkspace publicDemo={publicDemo} />;
}
