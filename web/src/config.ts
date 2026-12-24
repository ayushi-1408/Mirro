const local = location.hostname === 'localhost';

export const API = local ? 'http://localhost:8080/api' : 'https://mirro-api-n88f.onrender.com/api';
export const SYNC = local ? 'http://localhost:1234' : 'https://mirro-sync.onrender.com';
export const WS = SYNC.replace('http', 'ws');