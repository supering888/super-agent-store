// Vercel Serverless Function 入口
// 所有请求都 rewrite 到这里，再转给我们的 server.js handler
module.exports = (req, res) => {
  const handler = require('../../server.js');
  return handler(req, res);
};
