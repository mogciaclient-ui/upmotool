import DemoWorkspace from "../components/demo-workspace";
import ConnectedWorkspace from "../components/connected-workspace";
import { mode } from "../lib/server/config";
export const dynamic = "force-dynamic";
export default function Home() {
  return mode() === "demo" ? <DemoWorkspace /> : <ConnectedWorkspace />;
}
