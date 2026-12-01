// DM page entry. Each feature lives in its own module; they share one socket (../client.js).
import { socket, $, emit, onState, state } from '../client.js';
import { dmKey, masterRole } from './auth.js';
import './header.js';
import './modes.js';
import './fold.js';
import './exploration.js';
import './dungeon.js';
import './combat.js';
import './social.js';
import './characters.js';
import './codm.js';
import './data.js';
import './creatures.js';
import './saves.js';
import './rolls.js';
import './quiz.js';
import './puzzle.js';
import './web.js';
import './tracker.js';
import './world.js';
import './shops.js';
import './items.js';
import './downtime.js';
import './factions.js';
import './living.js';
import './map.js';
import './worldmap.js';
import './dgwindow.js'; // the dungeon editing tab under the world map (PR R)
import './town.js'; // town maps and visits under the world map (PR V)
import './weather.js';
import './gamepad.js';
import './suggestions.js';
import './journal.js';
import './camp.js';
import './inspiration.js';
import './legends.js';
import './moments.js';
import './storygraph.js'; // Story Nodes Graph with choice echoes, in Planning (Nov 21)
import './table.js';
import './chronicle.js';
import './dock.js';
import './endsession.js';
import './lore.js';
import './tableplay.js'; // asks, key bank, NPC memory and voices (PR AD)
import './designer.js'; // Creature Designer and lore wiki (PR W)
import './keywords.js'; // creature keyword bank and ideas in the designer (Nov 19)
import './menus.js';
import './reorder.js'; // re-orderable sidebar windows (Mike, Nov 17)
import './toggles.js'; // Show/Hide checkboxes become one toggle button (Mike, Nov 18)
import './undo.js';
import './keep.js'; // Keep star and Storybook link (src/storybook.js)
import './modules.js';
import './challenges.js'; // negotiation, montage tests, victories (Nov 30) // Planning › Modules: switch whole features on or off (src/features.js)
import { isoStage } from '../iso3d.js';


window.dmEmit = emit; // used by the live voice panel in stt.js (classic script)
Settings.mount({ table: { get: () => state()?.settings.display || {}, set: (display) => emit('dm:settings', { display }) } });
// The laptop is the speaker only when no /screen tab is open (e.g. TV mirroring the laptop), unless the DM picks
// TV or Laptop under Soundscape › Output. Never a helper's phone.
CombatFx.listen(socket, { role: 'dm' }); // combat effects on the DM page; the DM's cues carry the numbers (public/combatfx.js)
AudioOut.init(socket, { isOutput: (s) => !masterRole() && (!s || !s.screens), device: 'laptop', eligible: () => !masterRole() });
const renderAtmo = Atmo.mount($('#atmo'), { emit, key: dmKey });
const renderSound = Soundscape.mount($('#soundscape'), { emit, role: masterRole }); // DM and Music Co-DM
// The Music Co-DM's page is this one card, so it opens unfolded (the DM's starts folded like every tab card).
window.addEventListener('dm:role', (e) => { if (e.detail === 'music') $('#soundscape').classList.remove('folded'); });
// The 3D battle map sits over the stage's main area in combat (public/js/iso3d.js).
// Clicking a unit on it shows that unit's stats in the hero column (public/js/dm/chronicle.js listens).
const iso = isoStage($('#stage'), { role: 'dm', socket, emit, slotSel: '.stage-main', onSelect: (id) => window.dispatchEvent(new CustomEvent('iso:select', { detail: id })) });
window.IsoDm = iso; // handle for debugging

// The preview mirrors the TV: the world map (with the dungeon pop-up over it) while it is on the TV in exploration.
onState((s) => {
  if (s.worldMap?.onTv && !s.shopPop && window.WorldMap && !window.Features?.off(s, 'worldmap')) WorldMap.tv($('#stage'), s, { dm: true });
  else Stage.stage($('#stage'), s);
  iso.update(s);
  renderAtmo(s);
  renderSound(s);
});
