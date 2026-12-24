const local = location.hostname === 'localhost';

export const API = local ? 'http://localhost:8080/api' : 'https://dashboard.render.com/web/srv-dcmqrbt6e07s73dod9f0/deploys/dep-dcmqrc56e07s73dodakg/api';
export const SYNC = local ? 'http://localhost:1234' : 'https://dashboard.render.com/web/srv-dcmqqt6c6qcc73b5b280/deploys/dep-dcmqqtmc6qcc73b5b3f0';
export const WS = SYNC.replace('http', 'ws');