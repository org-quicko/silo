import '@framer/plugin/framer.css';
import './App.css';

import { framer } from '@framer/plugin';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';

void framer.showUI({
  position: 'top right',
  width: 320,
  height: 560,
  minWidth: 280,
  minHeight: 400,
  resizable: true,
});

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
