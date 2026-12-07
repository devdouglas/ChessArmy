import {
  applyAction,
  getPiece,
  previewMove,
  type GameState,
} from '../src/engine';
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
  const s = board();
  const a = s.pieces.find((p) => p.type === 'soldier' && p.side === 'red')!;
  const plan = previewMove(s, a, { col: 3, row: 3 });
  assert(plan.hits.some((h) => h.id !== a.id && h.fatal), 'melee kills');
  assert(plan.stop.col === 2 && plan.stop.row === 3, 'kill stays on approach');
  const after = applyAction(s, { kind: 'move', pieceId: a.id, to: { col: 3, row: 3 } });
  const stayed = getPiece(after, a.id)!;
  assert(stayed.col === 2 && stayed.row === 3, 'piece stayed on approach');
  assert(!after.pieces.some((p) => p.side === 'blue' && p.type === 'soldier'), 'victim gone');
  console.log('repro-melee-no-occupy: ok');
}

main();
