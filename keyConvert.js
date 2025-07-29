const fs = require('fs');

const keyPath = './firebase-admin-key.json'; // Your Firebase Admin SDK file path
const jsonKey = fs.readFileSync(keyPath);
const base64Key = Buffer.from(jsonKey).toString('base64');

console.log(base64Key);
