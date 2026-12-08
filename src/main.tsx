import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/modern.css';
import './styles/themes/gradient.css';
import './styles/themes/neon.css';
import './styles/themes/emerald.css';
import './styles/themes/sunset.css';
import './styles/themes/ocean.css';
import './styles/themes/nord.css';
import './styles/themes/dracula.css';
import './styles/themes/coffee.css';
import './styles/themes/royal.css';
import './styles/themes/graphite.css';
import './styles/theme.css';
import { App } from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Не найден корневой элемент #root в index.html');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
