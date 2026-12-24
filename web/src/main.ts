import { bootstrapApplication } from '@angular/platform-browser';
import { Board } from './board';
import { Home } from './home';

const root = new URLSearchParams(location.search).has('board') ? Board : Home;
bootstrapApplication(root as typeof Board).catch(console.error);