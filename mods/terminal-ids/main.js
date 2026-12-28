import { View } from "gpui-kit";
import { props } from "herdr";
import Agents from "./agents.js";
import Finder from "./find.js";
import Pane from "./pane.js";

// mod.open can supply just an overlay ID. The sort popup still belongs to Agents.
export default class TerminalIds extends View {
  init(options, cx) {
    const { role, overlay, pane, sortMenu } = props() ?? {};
    const Content = sortMenu || role === "agents" ? Agents
      : role === "find" || (overlay && !role && !pane) ? Finder : Pane;
    this.content = new Content();
    this.content.init(options, cx);
  }

  render(cx) {
    return this.content.render(cx);
  }

  close(cx) {
    this.content.close?.(cx);
  }
}
