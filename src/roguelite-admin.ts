/**
 * Editor tab: configure roguelite prices, unlocks, regions, and globals.
 */
import {
  BREAKABLE_OBSTACLE_TYPES,
  PROMOTION_TOKEN_TYPES,
  TOKEN_LABEL,
  UNIT_TOKEN_LABEL,
  isBreakableObstacleType,
  type PromotionTokenType,
  type UnitType,
} from './engine';
import { blessingGlyphSvg, pieceIconSvg, unitTokenGlyphSvg } from './icons';
import { BLESSING_BLURB, BLESSING_LABEL, BLESSING_TYPES } from './blessings';
import { eraIsWip } from './period';
import {
  applyRogueConfig,
  getRogueConfig,
  getRogueProgress,
  hasRogueConfigOverride,
  promoRogueCfg,
  blessingRogueCfg,
  reloadShippedRogueConfig,
  saveRogueConfigLocal,
  hasRogueConfigBackup,
  getRogueServerState,
  sanitizeUnlock,
  type RogueBlessingCfg,
  type RogueConfig,
  type RogueGoalCfg,
  ROGUE_MAP_RADIUS_MAX,
  ROGUE_MAP_RADIUS_MIN,
  defaultRogueGoal,
  type RoguePromoCfg,
  type RogueRegionCfg,
  type RogueUnitCfg,
  type RogueUnlock,
  type RogueUnlockCondition,
  type RogueUnlockType,
  ROGUE_UNLOCK_TYPE_LABEL,
  ROGUE_UNLOCK_TYPES,
  describeUnlock,
  type UnlockConditionStatus,
  unlockBattleParamMax,
  listRogueRegionPresets,
  regionRogueCfg,
  unitRogueCfg,
  unlockSatisfied,
} from './roguelite-config';
import {
  UNIT_CATEGORIES,
  UNIT_CATEGORY_LABEL,
  UNIT_CLASS_LABEL,
  UNIT_CLASSES,
  UNIT_STATS,
  UNIT_TYPES,
  type UnitCategory,
} from './roster';

export const ROGUE_ADMIN_ERA_KEY = 'chessarmy-roguelite-admin-era-v1';

export function getRogueAdminEra(): UnitCategory {
  try {
    if (typeof localStorage === 'undefined') return 'ancient';
    const raw = localStorage.getItem(ROGUE_ADMIN_ERA_KEY);
    if (raw && (UNIT_CATEGORIES as readonly string[]).includes(raw)) return raw as UnitCategory;
  } catch {
    /* private mode */
  }
  return 'ancient';
}

export function isRogueAdminEra(v: unknown): v is UnitCategory {
  return typeof v === 'string' && (UNIT_CATEGORIES as readonly string[]).includes(v);
}

export function setRogueAdminEra(era: UnitCategory): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(ROGUE_ADMIN_ERA_KEY, era);
  } catch {
    /* private mode */
  }
}

export const ROGUE_ADMIN_USED_ONLY_KEY = 'chessarmy-roguelite-admin-used-only-v1';

export function getRogueAdminUsedOnly(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(ROGUE_ADMIN_USED_ONLY_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRogueAdminUsedOnly(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ROGUE_ADMIN_USED_ONLY_KEY, on ? '1' : '0');
    }
  } catch {
    /* private mode */
  }
}

/** Same grouping as the Units editor: class headers, then value, then name. */
export function unitsGroupedLikeEditor(era: UnitCategory): { cls: string; label: string; types: UnitType[] }[] {
  const shown = UNIT_TYPES.filter((t) => UNIT_STATS[t]?.category === era);
  return UNIT_CLASSES.map((cls) => {
    const types = shown
      .filter((t) => UNIT_STATS[t].unitClass === cls)
      .sort(
        (a, b) =>
          UNIT_STATS[a].value - UNIT_STATS[b].value ||
          UNIT_STATS[a].name.localeCompare(UNIT_STATS[b].name),
      );
    return { cls, label: UNIT_CLASS_LABEL[cls], types };
  }).filter((g) => g.types.length);
}

export function rogueEraFilterHtml(selected: UnitCategory): string {
  const buttons = UNIT_CATEGORIES.map(
    (c) =>
      `<button type="button" data-rogue-era="${c}" class="${selected === c ? 'active' : ''}">${UNIT_CATEGORY_LABEL[c]}${eraIsWip(c) ? '<span class="era-wip">under construction</span>' : ''}</button>`,
  ).join('');
  return `<div class="unit-filter rogue-era-filter" role="radiogroup" aria-label="Era">${buttons}</div>`;
}

function rogueAdminFiltersHtml(selected: UnitCategory): string {
  const usedOnly = getRogueAdminUsedOnly();
  return `<div class="rogue-admin-filters">
    ${rogueEraFilterHtml(selected)}
    <label class="chk rogue-used-only"><input type="checkbox" data-rogue-used-only${usedOnly ? ' checked' : ''} /> Enabled only</label>
  </div>`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Used units (plus the current selection so a stale pick stays visible), grouped like the Units editor. */
function usedUnitTypeOptions(
  selected: string | null | undefined,
  draft: RogueConfig,
  emptyLabel = 'Choose a unit…',
): string {
  const opts = [`<option value=""${selected ? '' : ' selected'}>${esc(emptyLabel)}</option>`];
  const byCat: Record<string, UnitType[]> = {};
  for (const typ of UNIT_TYPES) {
    const used = unitRogueCfgMerged(typ, draft).used;
    if (!used && typ !== selected) continue;
    const cat = UNIT_STATS[typ]?.category ?? 'other';
    (byCat[cat] ??= []).push(typ);
  }
  for (const cat of UNIT_CATEGORIES) {
    const list = byCat[cat] ?? [];
    if (!list.length) continue;
    opts.push(`<optgroup label="${esc(UNIT_CATEGORY_LABEL[cat])}">`);
    for (const typ of list) {
      const name = UNIT_STATS[typ]?.name ?? typ;
      opts.push(
        `<option value="${esc(typ)}"${selected === typ ? ' selected' : ''}>${esc(name)}</option>`,
      );
    }
    opts.push('</optgroup>');
  }
  return opts.join('');
}

function obstacleTypeOptions(selected: string | null | undefined): string {
  return [
    `<option value=""${selected ? '' : ' selected'}>Any obstacle</option>`,
    ...BREAKABLE_OBSTACLE_TYPES.map(
      (typ) =>
        `<option value="${typ}"${selected === typ ? ' selected' : ''}>${esc(TOKEN_LABEL[typ])}</option>`,
    ),
  ].join('');
}

function unlockNumberInput(
  key: 'count' | 'battle',
  value: number,
  title: string,
  max: number,
): string {
  return `<input type="number" class="rogue-unlock-x" min="1" max="${max}" step="1" data-unlock-param="${key}" value="${value}" title="${esc(title)}" aria-label="${esc(title)}" />`;
}

type UnlockEditorOpts = { battleMax: number; draft: RogueConfig };

function conditionParams(cond: RogueUnlockCondition, opts: UnlockEditorOpts): string {
  const phrase = (inner: string) => `<span class="rogue-unlock-phrase">${inner}</span>`;
  if (cond.type === 'playGames') {
    return phrase(
      `Play ${unlockNumberInput('count', cond.count, 'Games to play', 999)} games`,
    );
  }
  if (cond.type === 'haveCoins') {
    return phrase(
      `Have ${unlockNumberInput('count', cond.count, 'Coins in purse', 9999)} coins`,
    );
  }
  if (cond.type === 'reachBattle') {
    return phrase(
      `Reach battle ${unlockNumberInput('battle', cond.battle, 'Battle to reach', opts.battleMax)}`,
    );
  }
  if (cond.type === 'reachBattleNoLoss') {
    return phrase(
      `Reach battle ${unlockNumberInput('battle', cond.battle, 'Battle to reach with no losses', opts.battleMax)} with no losses`,
    );
  }
  if (cond.type === 'killUnits') {
    return phrase(
      `Kill ${unlockNumberInput('count', cond.count, 'How many to kill', 9999)}
      <select data-unlock-param="unitType" aria-label="Unit type">${usedUnitTypeOptions(cond.unitType, opts.draft, 'Any unit')}</select>`,
    );
  }
  if (cond.type === 'winWithUnits') {
    return phrase(
      `Win a battle with ${unlockNumberInput('count', cond.count, 'How many in the winning army', 99)}
      <select data-unlock-param="unitType" aria-label="Unit type">${usedUnitTypeOptions(cond.unitType, opts.draft)}</select>`,
    );
  }
  if (cond.type === 'killsWith') {
    return phrase(
      `Get ${unlockNumberInput('count', cond.count, 'How many kills', 9999)} kills with
      <select data-unlock-param="unitType" aria-label="Unit type">${usedUnitTypeOptions(cond.unitType, opts.draft)}</select>`,
    );
  }
  if (cond.type === 'breakObstacles') {
    return phrase(
      `Break ${unlockNumberInput('count', cond.count, 'How many to break', 9999)}
      <select data-unlock-param="obstacleType" aria-label="Obstacle type">${obstacleTypeOptions(cond.obstacleType)}</select>`,
    );
  }
  return '';
}

function unlockEditor(name: string, unlock: RogueUnlock, opts: UnlockEditorOpts): string {
  const conds = sanitizeUnlock(unlock);
  const rows = conds
    .map((cond, i) => {
      const typ = cond.type;
      const optsTypes = ROGUE_UNLOCK_TYPES.map(
        (t) =>
          `<option value="${t}"${typ === t ? ' selected' : ''}>${esc(ROGUE_UNLOCK_TYPE_LABEL[t])}</option>`,
      ).join('');
      return `<div class="rogue-unlock" data-unlock-index="${i}">
      <select data-unlock-type aria-label="Condition type">${optsTypes}</select>
      ${conditionParams(cond, opts)}
      <button type="button" class="ghost rogue-unlock-del" data-unlock-del title="Remove condition">×</button>
    </div>`;
    })
    .join('');
  return `<div class="rogue-conds" data-unlock-scope="${esc(name)}">
    ${rows}
    <button type="button" class="ghost rogue-unlock-add" data-unlock-add="${esc(name)}">Add condition</button>
  </div>`;
}

function chk(name: string, on: boolean, title = '', locked = false): string {
  const shown = on && !locked;
  return `<input type="checkbox" data-flag="${esc(name)}"${shown ? ' checked' : ''} data-kept="${on ? '1' : '0'}"${locked ? ' disabled' : ''}${title ? ` title="${esc(title)}"` : ''} />`;
}

const ROGUE_POOL_FLAGS = ['inShop', 'inStartPool', 'inEnemyPool', 'enemyAllowed'] as const;

/** Read a flag, using the stored value when the box is locked (disabled + visually off). */
export function readKeptFlag(el: HTMLInputElement | null | undefined, fallback = false): boolean {
  if (!el) return fallback;
  if (el.disabled) return el.dataset.kept === '1';
  return el.checked;
}

/** Show Shop/Start/Enemy (or promo Shop/Enemy) as off+locked when Enabled is unchecked, without dropping stored values. */
export function applyRogueRowEnabled(row: HTMLElement, enabled: boolean): void {
  row.classList.toggle('rogue-row-off', !enabled);
  for (const name of ROGUE_POOL_FLAGS) {
    const el = row.querySelector<HTMLInputElement>(`[data-flag="${name}"]`);
    if (!el) continue;
    if (!enabled) {
      el.dataset.kept = el.checked ? '1' : '0';
      el.checked = false;
      el.disabled = true;
    } else {
      el.disabled = false;
      el.checked = el.dataset.kept === '1';
    }
  }
}

export function unitIcon(type: UnitType): string {
  return `<svg class="side-icon rogue-ov-icon" viewBox="-10 -10 20 20" width="28" height="28" aria-hidden="true">
    <circle cx="0" cy="0" r="9.5" fill="#3d4a3a" />
    <g fill="#e8ebe6" color="#e8ebe6">${pieceIconSvg(type, 16)}</g>
  </svg>`;
}

export function promoIcon(id: PromotionTokenType): string {
  return `<svg class="rogue-ov-icon" viewBox="-12 -12 24 24" width="28" height="28" aria-hidden="true">${unitTokenGlyphSvg(id, 18)}</svg>`;
}

export function renderRogueConfigPage(
  draft: RogueConfig,
  dirty: boolean,
): string {
  const g = draft.globals;
  const unlockOpts = { battleMax: unlockBattleParamMax(g), draft };
  const era = getRogueAdminEra();
  const usedOnly = getRogueAdminUsedOnly();
  const groups = unitsGroupedLikeEditor(era)
    .map((group) => ({
      ...group,
      types: usedOnly ? group.types.filter((typ) => unitRogueCfgMerged(typ, draft).used) : group.types,
    }))
    .filter((group) => group.types.length);

  const unitRow = (t: UnitType) => {
    const s = UNIT_STATS[t];
    const c = unitRogueCfgMerged(t, draft);
    const name = s?.name ?? t;
    return `<tr data-unit="${esc(t)}"${c.used ? '' : ' class="rogue-row-off"'}>
          <td>${chk('used', c.used, 'Enabled in roguelite')}</td>
          <td class="rogue-ico">${unitIcon(t)}</td>
          <td><strong>${esc(name)}</strong><div class="lvl-meta">${esc(t)}</div></td>
          <td class="rogue-num">${s?.value ?? '—'}</td>
          <td><input type="number" min="0" max="9999" data-field="price" value="${c.price ?? ''}" placeholder="${s?.value ?? 0}" title="Gold. Blank = unit value (${s?.value ?? 0})" /></td>
          <td><input type="number" min="1" max="999" data-field="fromBattle" value="${c.fromBattle}" title="First battle in a run" /></td>
          <td><input type="number" min="1" max="999" data-field="toBattle" value="${c.toBattle ?? ''}" placeholder="—" title="Last battle (blank = no cap)" /></td>
          <td>${unlockEditor(`u:${t}`, c.unlock, unlockOpts)}</td>
          <td>${chk('inShop', c.inShop, '', !c.used)}</td>
          <td>${chk('inStartPool', c.inStartPool, '', !c.used)}</td>
          <td>${chk('inEnemyPool', c.inEnemyPool, '', !c.used)}</td>
        </tr>`;
  };

  const unitTables = groups.length
    ? groups
        .map(
          (group) => `
      <section class="rogue-admin-section unit-class-group" id="rogue-sec-units-${esc(era)}-${esc(group.cls)}">
        <h3 class="unit-class-label">${esc(group.label)}</h3>
        <div class="ai-check-wrap rogue-table-wrap">
          <table class="ai-check rogue-table rogue-units">
            <thead>
              <tr>
                <th>Enabled</th><th></th><th>Unit</th><th>Value</th><th>Price</th>
                <th>From</th><th>To</th><th>Unlock</th><th>Shop</th><th>Start</th><th>Enemy</th>
              </tr>
            </thead>
            <tbody>${group.types.map(unitRow).join('')}</tbody>
          </table>
        </div>
      </section>`,
        )
        .join('')
    : `<p class="editor-empty">No ${esc(UNIT_CATEGORY_LABEL[era])} units.</p>`;

  const promoRows = PROMOTION_TOKEN_TYPES.filter((id) => !usedOnly || promoRogueCfgMerged(id, draft).used).map((id) => {
    const c = promoRogueCfgMerged(id, draft);
    return `<tr data-promo="${id}"${c.used ? '' : ' class="rogue-row-off"'}>
      <td>${chk('used', c.used, 'Enabled in roguelite')}</td>
      <td class="rogue-ico">${promoIcon(id)}</td>
      <td><strong>${esc(UNIT_TOKEN_LABEL[id])}</strong><div class="lvl-meta">${id}</div></td>
      <td><input type="number" min="1" max="999" data-field="fromBattle" value="${c.fromBattle}" /></td>
      <td>${unlockEditor(`p:${id}`, c.unlock, unlockOpts)}</td>
      <td>${chk('inShop', c.inShop, '', !c.used)}</td>
      <td>${chk('enemyAllowed', c.enemyAllowed, '', !c.used)}</td>
    </tr>`;
  }).join('');

  const blessingRows = BLESSING_TYPES.filter((id) => !usedOnly || blessingRogueCfg(id, draft).used)
    .map((id) => {
      const c: RogueBlessingCfg = blessingRogueCfg(id, draft);
      return `<tr data-blessing="${id}"${c.used ? '' : ' class="rogue-row-off"'}>
      <td>${chk('used', c.used, 'Enabled in roguelite')}</td>
      <td class="rogue-ico">${blessingGlyphSvg(id, 28)}</td>
      <td><strong>${esc(BLESSING_LABEL[id])}</strong><div class="lvl-meta">${id}</div><div class="lvl-meta">${esc(BLESSING_BLURB[id])}</div></td>
      <td><input type="number" min="1" max="999" data-field="fromBattle" value="${c.fromBattle}" /></td>
      <td>${unlockEditor(`b:${id}`, c.unlock, unlockOpts)}</td>
    </tr>`;
    })
    .join('');

  const regionRows = listRogueRegionPresets(draft)
    .filter((r) => !usedOnly || regionRogueCfgMerged(r.id, draft).enabled)
    .map((r) => {
      const c = regionRogueCfgMerged(r.id, draft);
      const kind = r.builtin ? 'Built-in' : 'Custom';
      return `<tr data-region="${esc(r.id)}">
            <td>${chk('enabled', c.enabled, 'Enabled in roguelite Auto')}</td>
            <td><strong>${esc(r.name)}</strong><div class="lvl-meta">${esc(r.id)} · ${kind} · difficulty ${r.difficulty}</div></td>
            <td><input type="number" min="1" max="999" data-field="fromBattle" value="${c.fromBattle}" title="First battle this preset can appear" /></td>
            <td><input type="number" min="1" max="999" data-field="toBattle" value="${c.toBattle ?? ''}" placeholder="—" title="Last battle (blank = no cap)" /></td>
            <td><input type="number" min="0" max="999" data-field="weight" value="${c.weight}" title="Relative chance when Auto picks among eligible presets" /></td>
          </tr>`;
    })
    .join('');

  const override = hasRogueConfigOverride();

  return `
    <div class="rogue-admin" id="rogue-admin">
      <div class="ai-editor-head rogue-admin-head">
        <h2>Roguelite config</h2>
        <span class="lvl-meta" id="rogue-admin-dirty">${dirty ? 'Unsaved changes (this browser)' : override ? rogueSaveLabel() : 'Shipped defaults'}</span>
        <div class="rogue-admin-actions">
          ${hasRogueConfigBackup() ? '<button type="button" class="ghost" id="rogue-cfg-restore" title="Undo the last save: put back the config from before it">Restore previous save</button>' : ''}
          <button type="button" class="ghost" id="rogue-cfg-reset">Reset to shipped</button>
        </div>
      </div>
      <p class="ai-editor-lead">Prices, unlocks, in-run availability, starting gold, and the goal battles. Changes are saved immediately in this browser (localStorage); the save before the last one is kept for “Restore previous save”. Shipped defaults come from <code>public/data/roguelite.json</code>. Seeded values match the previous hard-coded rules, so play does not change until you edit this. Current unlocks are on the Unlocks tab.</p>
      ${rogueAdminFiltersHtml(era)}

      <section class="rogue-admin-section" id="rogue-sec-globals">
        <h3>Run settings</h3>
        <div class="rogue-globals">
          <label>Starting gold <input type="number" min="0" max="9999" data-global="startGold" value="${g.startGold}" /></label>
          <label>Starting unit count <input type="number" min="1" max="16" data-global="startCount" value="${g.startCount}" /></label>
          <label>Shop size <input type="number" min="1" max="12" data-global="shopSize" value="${g.shopSize}" /></label>
          <label>Promo cost (after first) <input type="number" min="0" max="99" data-global="promoCost" value="${g.promoCost}" /></label>
          <label class="chk"><input type="checkbox" data-global-flag="firstPromoFree"${g.firstPromoFree ? ' checked' : ''} /> First promo free</label>
          <label>Enemy promos from battle <input type="number" min="1" max="999" data-global="enemyPromoStart" value="${g.enemyPromoStart}" /></label>
          <label>Scout regenerates each <input type="number" min="0" max="20" data-global="scoutRegenPer" value="${g.scoutRegenPer}" /></label>
          <label>Wealthy gold each <input type="number" min="0" max="20" data-global="wealthyGoldPer" value="${g.wealthyGoldPer}" /></label>
          <label>Gold per star <input type="number" min="0" max="20" data-global="starGoldPerStar" value="${g.starGoldPerStar}" /></label>
          <label class="chk"><input type="checkbox" data-global-flag="endlessAfterGoal"${g.endlessAfterGoal ? ' checked' : ''} /> Endless after the goal</label>
        </div>
      </section>

      ${goalsSectionHtml(draft)}

      <section class="rogue-admin-section" id="rogue-sec-regions">
        <h3>Regions <span class="lvl-meta">Map-generation presets. Auto picks an enabled preset in the from/to range, weighted. Seeded to match the previous difficulty tiers (1–3: Village &amp; Long grass; 4–7: those plus Dense forest, Marshland, Highlands; 8+: plus Fortified ridge &amp; Badlands). Open field stays off. “Region cleared” unlocks refer to these preset ids.</span></h3>
        <div class="ai-check-wrap rogue-table-wrap">
          <table class="ai-check rogue-table rogue-regions">
            <thead><tr><th>Enabled</th><th>Preset</th><th>From</th><th>To</th><th>Weight</th></tr></thead>
            <tbody>${regionRows}</tbody>
          </table>
        </div>
      </section>

      ${unitTables}

      <section class="rogue-admin-section" id="rogue-sec-promos">
        <h3>Promotions</h3>
        <div class="ai-check-wrap rogue-table-wrap">
          <table class="ai-check rogue-table">
            <thead>
              <tr>
                <th>Enabled</th><th></th><th>Promotion</th><th>From battle</th>
                <th>Unlock</th><th>Shop</th><th>Enemy</th>
              </tr>
            </thead>
            <tbody>${promoRows}</tbody>
          </table>
        </div>
      </section>

      <section class="rogue-admin-section" id="rogue-sec-blessings">
        <h3>Blessings <span class="lvl-meta">Gained at random when a player unit enters a temple (once per temple per battle). Only unlocked, enabled blessings can drop.</span></h3>
        <div class="ai-check-wrap rogue-table-wrap">
          <table class="ai-check rogue-table">
            <thead>
              <tr><th>Enabled</th><th></th><th>Blessing</th><th>From battle</th><th>Unlock</th></tr>
            </thead>
            <tbody>${blessingRows}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}


const GOAL_LIST_KINDS = ['units', 'promos', 'blessings'] as const;
type GoalListKind = (typeof GOAL_LIST_KINDS)[number];

function goalChipLabel(kind: GoalListKind, id: string): string {
  if (kind === 'units') return UNIT_STATS[id as UnitType]?.name ?? id;
  if (kind === 'promos') return UNIT_TOKEN_LABEL[id as PromotionTokenType] ?? id;
  return BLESSING_LABEL[id as (typeof BLESSING_TYPES)[number]] ?? id;
}

function goalPickOptions(kind: GoalListKind): string {
  if (kind === 'units') {
    return UNIT_CATEGORIES.map((cat) => {
      const types = UNIT_TYPES.filter(
        (t) => UNIT_STATS[t]?.category === cat && UNIT_STATS[t]?.recruitable,
      ).sort((a, b) => UNIT_STATS[a].name.localeCompare(UNIT_STATS[b].name));
      if (!types.length) return '';
      return `<optgroup label="${esc(UNIT_CATEGORY_LABEL[cat])}">${types
        .map((t) => `<option value="${t}">${esc(UNIT_STATS[t].name)}</option>`)
        .join('')}</optgroup>`;
    }).join('');
  }
  if (kind === 'promos') {
    return PROMOTION_TOKEN_TYPES.filter((id) => id !== 'general')
      .map((id) => `<option value="${id}">${esc(UNIT_TOKEN_LABEL[id])}</option>`)
      .join('');
  }
  return BLESSING_TYPES.map((id) => `<option value="${id}">${esc(BLESSING_LABEL[id])}</option>`).join('');
}

function goalListHtml(i: number, kind: GoalListKind, title: string, ids: readonly string[], hint = ''): string {
  const chips = ids
    .map(
      (id, n) =>
        `<span class="rogue-goal-chip" data-goal-chip="${kind}" data-value="${esc(id)}">${esc(goalChipLabel(kind, id))}<button type="button" class="ghost" data-goal-chip-del="${i}:${kind}:${n}" title="Remove">×</button></span>`,
    )
    .join('');
  return `<div class="rogue-goal-list">
    <span class="rogue-goal-list-title">${title}${hint ? ` <span class="lvl-meta">${hint}</span>` : ''}</span>
    <div class="rogue-goal-chips">${chips || '<span class="lvl-meta">none</span>'}</div>
    <div class="rogue-goal-pick">
      <select data-goal-pick="${i}:${kind}">${goalPickOptions(kind)}</select>
      <button type="button" class="ghost" data-goal-add="${i}:${kind}">Add</button>
    </div>
  </div>`;
}

function goalCardHtml(goal: RogueGoalCfg, i: number, count: number): string {
  const { prize, effects } = goal;
  return `<div class="rogue-goal" data-goal="${i}">
    <div class="rogue-goal-head">
      <label>Win battle <input type="number" min="1" max="999" data-goal-field="battle" value="${goal.battle}" /></label>
      <label class="rogue-goal-title">Title <input type="text" maxlength="60" data-goal-field="title" value="${esc(goal.title)}" placeholder="${i === count - 1 ? 'Roguelite complete' : 'Goal reached'}" /></label>
      ${i === count - 1 ? '<span class="lvl-meta">Last goal = end of the level</span>' : ''}
      <button type="button" class="ghost danger" data-goal-remove="${i}"${count > 1 ? '' : ' disabled'}>Remove</button>
    </div>
    <div class="rogue-goal-cols">
      <fieldset class="rogue-goal-box">
        <legend>Prize for winning it</legend>
        <label>Gold <input type="number" min="0" max="9999" data-goal-field="gold" value="${prize.gold}" /></label>
        ${goalListHtml(i, 'units', 'Units added to the army', prize.units, '(other eras are skipped)')}
        ${goalListHtml(i, 'promos', 'Permanent promotions', prize.promos, '(random survivor with a free slot each)')}
        ${goalListHtml(i, 'blessings', 'Blessings', prize.blessings)}
      </fieldset>
      <fieldset class="rogue-goal-box">
        <legend>Effects from the next battle</legend>
        <label>Map radius <input type="number" min="${ROGUE_MAP_RADIUS_MIN}" max="${ROGUE_MAP_RADIUS_MAX}" data-goal-field="mapRadius" value="${effects.mapRadius ?? ''}" placeholder="same" title="Hex radius of battle maps (default 5). Blank = unchanged." /></label>
        <label>Extra enemy units <input type="number" min="0" max="16" data-goal-field="enemyExtraUnits" value="${effects.enemyExtraUnits}" title="Added once, on top of the usual +1 per battle" /></label>
        <label>Shop size <input type="number" min="1" max="12" data-goal-field="shopSize" value="${effects.shopSize ?? ''}" placeholder="same" /></label>
        <label class="chk"><input type="checkbox" data-goal-flag="enemyPromosOn"${effects.enemyPromosOn ? ' checked' : ''} /> Enemy promotions active from next battle</label>
        <label class="chk" title="Mounted unit with the highest value. It keeps any General already in the army."><input type="checkbox" data-goal-flag="cavalryGeneral"${effects.cavalryGeneral ? ' checked' : ''} /> Add General promotion to the highest cavalry unit from next battle</label>
      </fieldset>
    </div>
  </div>`;
}

function goalsSectionHtml(draft: RogueConfig): string {
  const goals = draft.goals;
  const battles = goals.map((g) => g.battle);
  const dupes = battles.length !== new Set(battles).size;
  return `<section class="rogue-admin-section" id="rogue-sec-goals">
    <h3>Goal battles <span class="lvl-meta">Winning a goal battle pays its prize and changes the rules from the next battle on (later goals override earlier ones). The last goal ends the level (then endless, if enabled). Default: one goal at battle 10.</span></h3>
    ${dupes ? '<p class="lvl-meta rogue-goal-warn">Two goals share a battle number. Only one is kept.</p>' : ''}
    <div class="rogue-goals">${goals.map((g, i) => goalCardHtml(g, i, goals.length)).join('')}</div>
    <button type="button" class="ghost" id="rogue-goal-new">+ Add goal battle</button>
  </section>`;
}

export function newRogueGoalAfter(goals: RogueGoalCfg[]): RogueGoalCfg {
  const last = goals.reduce((m, g) => Math.max(m, g.battle), 0);
  return defaultRogueGoal(last + 10);
}

/** Add or drop one chip on a goal (called by the page after syncing the form). */
export function editRogueGoalList(
  draft: RogueConfig,
  goalIndex: number,
  kind: string,
  op: { add: string } | { remove: number },
): void {
  const goal = draft.goals[goalIndex];
  if (!goal || !(GOAL_LIST_KINDS as readonly string[]).includes(kind)) return;
  const list = goal.prize[kind as GoalListKind] as string[];
  if ('add' in op) {
    if (op.add && list.length < 12) list.push(op.add);
  } else {
    list.splice(op.remove, 1);
  }
}

function readGoals(root: ParentNode, prev: RogueGoalCfg[]): RogueGoalCfg[] {
  const cards = [...root.querySelectorAll<HTMLElement>('[data-goal]')];
  if (!cards.length) return prev;
  return cards.map((card) => {
    const field = (name: string) =>
      card.querySelector<HTMLInputElement>(`[data-goal-field="${name}"]`)?.value ?? '';
    const chips = (kind: string) =>
      [...card.querySelectorAll<HTMLElement>(`[data-goal-chip="${kind}"]`)].map((c) => c.dataset.value ?? '');
    const goal = defaultRogueGoal(Number(field('battle')) || 1);
    goal.title = field('title');
    goal.prize = {
      gold: Number(field('gold')) || 0,
      units: chips('units') as RogueGoalCfg['prize']['units'],
      promos: chips('promos') as RogueGoalCfg['prize']['promos'],
      blessings: chips('blessings') as RogueGoalCfg['prize']['blessings'],
    };
    goal.effects = {
      mapRadius: numOrNull(field('mapRadius')),
      enemyPromosOn: !!card.querySelector<HTMLInputElement>('[data-goal-flag="enemyPromosOn"]')?.checked,
      enemyExtraUnits: Number(field('enemyExtraUnits')) || 0,
      cavalryGeneral: !!card.querySelector<HTMLInputElement>('[data-goal-flag="cavalryGeneral"]')?.checked,
      shopSize: numOrNull(field('shopSize')),
    };
    return goal;
  });
}

const COUNTER_UNLOCK_TYPES = new Set([
  'playGames',
  'reachBattle',
  'killUnits',
  'haveCoins',
  'reachBattleNoLoss',
  'winWithUnits',
  'killsWith',
  'breakObstacles',
]);

export function unlockProgressPct(d: Pick<UnlockConditionStatus, 'current' | 'target' | 'done' | 'type'>): number | null {
  if (!COUNTER_UNLOCK_TYPES.has(d.type)) return null;
  if (d.done || d.target <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((100 * Math.max(0, d.current)) / d.target)));
}

function unlockConditionDetail(d: UnlockConditionStatus): string {
  const pct = unlockProgressPct(d);
  const label = `<span class="rogue-unlock-cond-label">${esc(d.label)}</span>`;
  if (pct == null) {
    return `<span class="rogue-unlock-cond">${label}<span class="rogue-unlock-cond-text">${esc(d.text)}</span></span>`;
  }
  return `<span class="rogue-unlock-cond">${label}
    <span class="rogue-unlock-prog">
      <span class="rogue-unlock-prog-text">${esc(d.text)}</span>
      <span class="rogue-unlock-prog-bar" role="progressbar" aria-valuenow="${Math.max(0, Math.min(d.current, d.target))}" aria-valuemin="0" aria-valuemax="${Math.max(1, d.target)}" aria-valuetext="${esc(d.text)}" aria-label="${esc(`${d.label}: ${d.text}`)}">
        <span class="rogue-unlock-prog-fill" style="width: ${pct}%"></span>
      </span>
    </span>
  </span>`;
}

function unlocksConditionDetails(conds: UnlockConditionStatus[], unlocked: boolean): string {
  if (unlocked || !conds.length) return '';
  return `<span class="rogue-ov-why">${conds.map(unlockConditionDetail).join('')}</span>`;
}

export function renderRogueUnlocksPage(): string {
  const era = getRogueAdminEra();
  const progress = getRogueProgress();
  const battle = Math.max(1, progress.bestBattle);
  const groups = unitsGroupedLikeEditor(era);
  const unitBlocks = groups.length
    ? groups
        .map((group) => {
          const items = group.types
            .map((t) => {
              const c = unitRogueCfg(t);
              if (!c.used) return '';
              const unlocked = unlockSatisfied(c.unlock, progress, battle);
              const cls = ['rogue-ov-item', unlocked ? '' : 'locked'].filter(Boolean).join(' ');
              const conds = describeUnlock(c.unlock, progress, battle);
              const why = unlocked
                ? `Unlocked · from battle ${c.fromBattle}${c.toBattle ? `–${c.toBattle}` : ''} · ${c.price ?? UNIT_STATS[t]?.value ?? 0}g`
                : conds.length
                  ? conds.map((d) => `${d.label} · ${d.text}`).join(' · ')
                  : 'Not yet unlocked';
              const detail = unlocksConditionDetails(conds, unlocked);
              return `<div class="${cls}" title="${esc(`${UNIT_STATS[t]?.name ?? t}: ${why}`)}">
          ${unitIcon(t)}
          <span class="rogue-ov-name">${esc(UNIT_STATS[t]?.name ?? t)}</span>
          ${detail}
        </div>`;
            })
            .join('');
          if (!items) return '';
          return `<div class="rogue-ov-group unit-class-group"><h3 class="unit-class-label">${esc(group.label)}</h3><div class="rogue-ov-grid">${items}</div></div>`;
        })
        .join('')
    : `<p class="editor-empty">No ${esc(UNIT_CATEGORY_LABEL[era])} units.</p>`;

  const ovPromos = PROMOTION_TOKEN_TYPES.map((id) => {
    const c = promoRogueCfg(id);
    if (!c.used) return '';
    const unlocked = unlockSatisfied(c.unlock, progress, battle);
    const cls = ['rogue-ov-item', unlocked ? '' : 'locked'].filter(Boolean).join(' ');
    const conds = describeUnlock(c.unlock, progress, battle);
    const why = unlocked
      ? 'Unlocked'
      : conds.length
        ? conds.map((d) => `${d.label} · ${d.text}`).join(' · ')
        : 'Not yet unlocked';
    const detail = unlocksConditionDetails(conds, unlocked);
    return `<div class="${cls}" title="${esc(`${UNIT_TOKEN_LABEL[id]}: ${why}`)}">
      ${promoIcon(id)}
      <span class="rogue-ov-name">${esc(UNIT_TOKEN_LABEL[id])}</span>
      ${detail}
    </div>`;
  }).join('');

  const ovBlessings = BLESSING_TYPES.map((id) => {
    const c = blessingRogueCfg(id);
    if (!c.used) return '';
    const unlocked = unlockSatisfied(c.unlock, progress, battle) && battle >= c.fromBattle;
    const cls = ['rogue-ov-item', unlocked ? '' : 'locked'].filter(Boolean).join(' ');
    const conds = describeUnlock(c.unlock, progress, battle);
    const why = unlocked
      ? 'Unlocked'
      : conds.length
        ? conds.map((d) => `${d.label} · ${d.text}`).join(' · ')
        : 'Not yet unlocked';
    const detail = unlocksConditionDetails(conds, unlocked);
    return `<div class="${cls}" title="${esc(`${BLESSING_LABEL[id]}: ${BLESSING_BLURB[id]} ${why}`)}">
      ${blessingGlyphSvg(id, 28)}
      <span class="rogue-ov-name">${esc(BLESSING_LABEL[id])}</span>
      ${detail}
    </div>`;
  }).join('');

  return `
    <div class="rogue-admin" id="rogue-unlocks">
      <div class="ai-editor-head rogue-admin-head">
        <h2>Unlocks</h2>
        <span class="lvl-meta">${progress.runsCompleted} run${progress.runsCompleted === 1 ? '' : 's'} completed · best battle ${progress.bestBattle}</span>
      </div>
      <p class="ai-editor-lead">Current unlockable state for this browser. Only units, promotions and blessings marked Enabled appear here; greyed items show the remaining condition and progress. Promotions are shown for every era.</p>
      ${rogueEraFilterHtml(era)}
      ${unitBlocks}
      <div class="rogue-ov-group"><h3 class="unit-class-label">Promotions</h3><div class="rogue-ov-grid">${ovPromos}</div></div>
      ${ovBlessings ? `<div class="rogue-ov-group"><h3 class="unit-class-label">Blessings</h3><div class="rogue-ov-grid">${ovBlessings}</div></div>` : ''}
      <div class="rogue-ov-reset" style="margin-top:24px;display:flex;justify-content:center">
        <button type="button" class="ghost danger" id="rogue-reset-progress" title="Wipe all roguelite progress and unlocks in this browser">Reset progress</button>
      </div>
    </div>
  `;
}

function unitRogueCfgMerged(type: UnitType, draft: RogueConfig): RogueUnitCfg {
  const prev = getRogueConfig();
  applyRogueConfig(draft);
  const c = unitRogueCfg(type);
  applyRogueConfig(prev);
  return c;
}

function promoRogueCfgMerged(id: PromotionTokenType, draft: RogueConfig): RoguePromoCfg {
  const prev = getRogueConfig();
  applyRogueConfig(draft);
  const c = promoRogueCfg(id);
  applyRogueConfig(prev);
  return c;
}

function regionRogueCfgMerged(id: string, draft: RogueConfig): RogueRegionCfg {
  return regionRogueCfg(id, draft);
}

function battleMaxFromForm(scope: Element): number {
  const root = scope.closest('#rogue-admin') ?? scope;
  const goal = Math.max(
    0,
    ...[...root.querySelectorAll<HTMLInputElement>('[data-goal-field="battle"]')].map((el) => Number(el.value) || 0),
  );
  const endless = !!root.querySelector<HTMLInputElement>('[data-global-flag="endlessAfterGoal"]')?.checked;
  return unlockBattleParamMax({
    goalBattles: Number.isFinite(goal) && goal >= 1 ? goal : 10,
    endlessAfterGoal: endless,
  });
}

function readOneCondition(row: Element): RogueUnlockCondition {
  const type = (row.querySelector<HTMLSelectElement>('[data-unlock-type]')?.value ?? 'always') as RogueUnlockType;
  const num = (key: string, fallback: number, min = 1, max = 9999) => {
    const el = row.querySelector<HTMLInputElement>(`[data-unlock-param="${key}"]`);
    const n = Number(el?.value);
    const v = Number.isFinite(n) ? n : fallback;
    return Math.max(min, Math.min(max, Math.floor(v)));
  };
  const typ = row.querySelector<HTMLSelectElement>('[data-unlock-param="unitType"]')?.value ?? '';
  if (type === 'playGames') return { type, count: num('count', 1, 1, 999) };
  if (type === 'reachBattle' || type === 'reachBattleNoLoss') {
    return { type, battle: num('battle', 1, 1, battleMaxFromForm(row)) };
  }
  if (type === 'killUnits') return { type, count: num('count', 1), unitType: typ || null };
  if (type === 'haveCoins') return { type, count: num('count', 1, 1, 9999) };
  if (type === 'winWithUnits') return { type, count: num('count', 1, 1, 99), unitType: typ };
  if (type === 'killsWith') return { type, count: num('count', 1), unitType: typ };
  if (type === 'breakObstacles') {
    const obstacle = row.querySelector<HTMLSelectElement>('[data-unlock-param="obstacleType"]')?.value ?? '';
    return { type, count: num('count', 1), obstacleType: isBreakableObstacleType(obstacle) ? obstacle : null };
  }
  if (type === 'never') return { type: 'never' };
  return { type: 'always' };
}

function readUnlock(scope: Element, name: string): RogueUnlock {
  const root = scope.querySelector(`[data-unlock-scope="${CSS.escape(name)}"]`);
  if (!root) return sanitizeUnlock({ type: 'always' });
  const rows = [...root.querySelectorAll<HTMLElement>('[data-unlock-index]')];
  return sanitizeUnlock(rows.map(readOneCondition));
}

function numOrNull(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Read the form into a config object (does not persist). Hidden era rows are kept from `prev`. */
export function readRogueAdminForm(root: ParentNode, prev?: RogueConfig): RogueConfig {
  const num = (name: string, fallback: number) => {
    const el = root.querySelector<HTMLInputElement>(`[data-global="${name}"]`);
    const n = Number(el?.value);
    return Number.isFinite(n) ? n : fallback;
  };
  const flag = (name: string) =>
    !!root.querySelector<HTMLInputElement>(`[data-global-flag="${name}"]`)?.checked;
  const g = getRogueConfig().globals;
  const globals = {
    startGold: num('startGold', g.startGold),
    goalBattles: g.goalBattles,
    startCount: num('startCount', g.startCount),
    shopSize: num('shopSize', g.shopSize),
    promoCost: num('promoCost', g.promoCost),
    firstPromoFree: flag('firstPromoFree'),
    enemyPromoStart: num('enemyPromoStart', g.enemyPromoStart),
    scoutRegenPer: num('scoutRegenPer', g.scoutRegenPer),
    wealthyGoldPer: num('wealthyGoldPer', g.wealthyGoldPer),
    starGoldPerStar: num('starGoldPerStar', g.starGoldPerStar),
    endlessAfterGoal: flag('endlessAfterGoal'),
  };

  const units: Record<string, Partial<RogueUnitCfg>> = {};
  root.querySelectorAll<HTMLTableRowElement>('tr[data-unit]').forEach((tr) => {
    const id = tr.dataset.unit;
    if (!id) return;
    const flagOf = (n: string) =>
      readKeptFlag(tr.querySelector<HTMLInputElement>(`[data-flag="${n}"]`));
    units[id] = {
      used: flagOf('used'),
      price: numOrNull(tr.querySelector<HTMLInputElement>('[data-field="price"]')?.value ?? ''),
      fromBattle: Number(tr.querySelector<HTMLInputElement>('[data-field="fromBattle"]')?.value) || 1,
      toBattle: numOrNull(tr.querySelector<HTMLInputElement>('[data-field="toBattle"]')?.value ?? ''),
      unlock: readUnlock(tr, `u:${id}`),
      inShop: flagOf('inShop'),
      inStartPool: flagOf('inStartPool'),
      inEnemyPool: flagOf('inEnemyPool'),
    };
  });

  const promotions: Record<string, Partial<RoguePromoCfg>> = {};
  root.querySelectorAll<HTMLTableRowElement>('tr[data-promo]').forEach((tr) => {
    const id = tr.dataset.promo;
    if (!id) return;
    const flagOf = (n: string) =>
      readKeptFlag(tr.querySelector<HTMLInputElement>(`[data-flag="${n}"]`));
    promotions[id] = {
      used: flagOf('used'),
      fromBattle: Number(tr.querySelector<HTMLInputElement>('[data-field="fromBattle"]')?.value) || 1,
      unlock: readUnlock(tr, `p:${id}`),
      inShop: flagOf('inShop'),
      enemyAllowed: flagOf('enemyAllowed'),
    };
  });

  const blessings: Record<string, Partial<RogueBlessingCfg>> = {};
  root.querySelectorAll<HTMLTableRowElement>('tr[data-blessing]').forEach((tr) => {
    const id = tr.dataset.blessing;
    if (!id) return;
    blessings[id] = {
      used: readKeptFlag(tr.querySelector<HTMLInputElement>('[data-flag="used"]')),
      fromBattle: Number(tr.querySelector<HTMLInputElement>('[data-field="fromBattle"]')?.value) || 1,
      unlock: readUnlock(tr, `b:${id}`),
    };
  });

  const regions: Record<string, Partial<RogueRegionCfg>> = { ...getRogueConfig().regions };
  root.querySelectorAll<HTMLTableRowElement>('tr[data-region]').forEach((tr) => {
    const id = tr.dataset.region;
    if (!id) return;
    const flagOf = (n: string) => !!tr.querySelector<HTMLInputElement>(`[data-flag="${n}"]`)?.checked;
    regions[id] = {
      enabled: flagOf('enabled'),
      fromBattle: Number(tr.querySelector<HTMLInputElement>('[data-field="fromBattle"]')?.value) || 1,
      toBattle: numOrNull(tr.querySelector<HTMLInputElement>('[data-field="toBattle"]')?.value ?? ''),
      weight: Number(tr.querySelector<HTMLInputElement>('[data-field="weight"]')?.value),
    };
  });

  const goals = readGoals(root, prev?.goals ?? getRogueConfig().goals);
  globals.goalBattles = goals.reduce((m, x) => Math.max(m, x.battle), 1);

  return {
    version: 1,
    globals,
    goals,
    units: { ...(prev?.units ?? {}), ...units },
    promotions: { ...(prev?.promotions ?? {}), ...promotions },
    blessings: { ...(prev?.blessings ?? {}), ...blessings },
    regions,
  };
}


/** Header status line. Dirty and failed-save states are set by the caller. */
export function rogueSaveLabel(): string {
  switch (getRogueServerState()) {
    case 'saved':
      return 'Saved to server';
    case 'saving':
      return 'Saving to server…';
    case 'offline':
      return 'Saved in this browser. Server unreachable, will retry';
    default:
      return hasRogueConfigOverride() ? 'Saved in this browser' : 'Shipped defaults';
  }
}

export function persistRogueAdminDraft(draft: RogueConfig): boolean {
  return saveRogueConfigLocal(draft);
}

export async function resetRogueAdminDraft(): Promise<RogueConfig> {
  return reloadShippedRogueConfig();
}
