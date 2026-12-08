import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { APP_CONFIG, applyThemeCssVariables } from './config';

applyThemeCssVariables();
document.title = APP_CONFIG.appName;

const app = mount(App, {
  target: document.getElementById('app')!,
});

export default app;
