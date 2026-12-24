const local = location.hostname === 'localhost';

export const API = local ? 'http://localhost:8080/api' : 'https://YOUR-API.onrender.com/api';
export const SYNC = local ? 'http://localhost:1234' : 'https://YOUR-SYNC.onrender.com';
export const WS = SYNC.replace('http', 'ws');