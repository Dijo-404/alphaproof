const path = require("node:path");

module.exports = {
  apps: [
    {
      name: "alphaproof-keeper",
      cwd: __dirname,
      script: "dist/index.js",
      node_args: "--env-file=.env",
      autorestart: true,
      restart_delay: 10000,
      max_memory_restart: "300M",
      time: true,
    },
    {
      name: "alphaproof-sell",
      cwd: __dirname,
      script: "dist/sell.js",
      node_args: "--env-file=.env",
      autorestart: true,
      restart_delay: 10000,
      max_memory_restart: "200M",
      time: true,
    },
    {
      name: "alphaproof-news",
      cwd: path.join(__dirname, "../model"),
      script: "sh",
      args: ["-c", ". ../keeper/.env; export FIRECRAWL_API_KEY NEWS_EVERY_MIN NEWS_OUT; P=.venv/bin/python; [ -x $P ] || P=python3; exec $P news.py"],
      interpreter: "none",
      autorestart: true,
      restart_delay: 60000,
      time: true,
    },
  ],
};
