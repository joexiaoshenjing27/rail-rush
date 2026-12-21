export enum GameState {
  MENU = 'MENU',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  DYING = 'DYING',
  REVIVE = 'REVIVE',
  GAMEOVER = 'GAMEOVER',
}

export class StateMachine {
  private _state: GameState = GameState.MENU;

  get current(): GameState {
    return this._state;
  }

  transition(next: GameState): void {
    this._state = next;
  }

  is(state: GameState): boolean {
    return this._state === state;
  }
}
