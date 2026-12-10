import { View, div } from "gpui-kit";
import { props } from "herdr";
import { Scene } from "./scene.js";
import { Sectors } from "./sectors.js";
import { Hud } from "./hud.js";
import { Tad } from "./tad.js";
import { ShipMenu } from "./ship-menu.js";
import { SectorMenu } from "./sector-menu.js";
import { Guide, Tour } from "./guide.js";
import { Debrief } from "./debrief.js";
import { Board } from "./board.js";

// One mod, four places in the Flotilla layout, chosen by the block's `role` prop:
//   hud      the top bar: fleet counts, mission tally, map toggle, clock
//   sectors  spaces as sectors, their tabs as missions
//   scene    the star map and its ships
//   tad      TAD-OHW beside the terminal: the selected ship, his reports and
//            the fleet's updates
// and overlays: `ship-menu`, a ship's right-click menu (props: address);
// `sector-menu`, the sector list's right-click menu;
// `guide`, the field guide behind the HUD's ?; `tour`, the first-run tour;
// `debrief`, the day's mission debrief behind the HUD's mission tally;
// `board`, the mission board behind the HUD's Board button.
// The copies share the selected ship through shared state, so clicking a
// ship on the map updates TAD-OHW's panel.
const ROLES = { scene: Scene, sectors: Sectors, hud: Hud, tad: Tad, "ship-menu": ShipMenu, "sector-menu": SectorMenu, guide: Guide, tour: Tour, debrief: Debrief, board: Board };

export default class FlotillaMap extends View {
  init(p, cx) {
    const given = props() ?? p;
    const Role = ROLES[given?.role];
    this.role = Role ? new Role(cx, given) : null;
  }

  // Only the HUD has cleanup: it gives the window title and Dock badge back.
  close() {
    this.role?.close?.();
  }

  render(cx) {
    if (!this.role) return div().child(`flotilla-map: no role "${props()?.role}"`);
    return this.role.render(cx);
  }
}
