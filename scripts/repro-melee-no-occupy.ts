import {
  applyAction,
  getPiece,
  previewMove,
  type GameState,
} from '../src/engine';
import { setExperimentalOverride } from '../src/experimental';
import { createStateFromTerrain, emptyTerrain } from '../src/map';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function board(): GameState {
  const terrain = emptyTerrain(8, 6);
  const s = createStateFromTerrain(terrain, 'melee-no-occupy', 'pointy', [
    { type: 'soldier', col: 2, row: 3, side: 'red' },
    { type: 'soldier', col: 3, row: 3, side: 'blue' },
    { type: 'general', col: 0, row: 3, side: 'red' },
    { type: 'general', col: 7, row: 3, side: 'blue' },
  ]);
  s.turn = 'red';
  return s;
}

function main() {
  setExperimentalOverride('melee-no-occupy-kill', false);
  const stock = board();
  const a = stock.pieces.find((p) => p.type === 'soldier' && p.side === 'red')!;
  const planStock = previewMove(stock, a, { col: 3, row: 3 });
  assert(planStock.hits.some((h) => h.id !== a.id && h.fatal), 'stock kills');
  assert(planStock.stop.col === 3 && planStock.stop.row === 3, 'stock takes the hex');
  const afterStock = applyAction(stock, { kind: 'move', pieceId: a.id, to: { col: 3, row: 3 } });
  const moved = getPiece(afterStock, a.id)!;
  assert(moved.col === 3 && moved.row === 3, 'stock piece on kill hex');
  assert(!afterStock.pieces.some((p) => p.side === 'blue' && p.type === 'soldier'), 'victim gone');

  setExperimentalOverride('melee-no-occupy-kill', true);
  const exp = board();
  const a2 = exp.pieces.find((p) => p.type === 'soldier' && p.side === 'red')!;
  const planExp = previewMove(exp, a2, { col: 3, row: 3 });
  assert(planExp.hits.some((h) => h.id !== a2.id && h.fatal), 'exp kills');
  assert(planExp.stop.col === 2 && planExp.stop.row === 3, 'exp stays put');
  const afterExp = applyAction(exp, { kind: 'move', pieceId: a2.id, to: { col: 3, row: 3 } });
  const stayed = getPiece(afterExp, a2.id)!;
  assert(stayed.col === 2 && stayed.row === 3, 'exp piece stayed on approach');
  assert(!afterExp.pieces.some((p) => p.side === 'blue' && p.type === 'soldier'), 'exp victim gone');

  setExperimentalOverride('melee-no-occupy-kill', null);
  console.log('repro-melee-no-occupy: ok');
}

main();
