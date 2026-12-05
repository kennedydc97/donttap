import { Component } from '@angular/core';
import { LetterGameComponent } from './components/letter-game/letter-game.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [LetterGameComponent],
  template: '<app-letter-game />'
})
export class AppComponent {}
