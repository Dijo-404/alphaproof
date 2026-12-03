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
      cwd: __dirname,
      script: "sh",
      args: ["-c", ". ./.env; NEWS_OUT=${NEWS_OUT:-$NEWS_GATE}; export FIRECRAWL_API_KEY NEWS_EVERY_MIN NEWS_OUT; P=../model/.venv/bin/python; [ -x $P ] || P=python3; exec $P ../model/news.py"],
      interpreter: "none",
      autorestart: true,
      restart_delay: 60000,
      time: true,
    },
  ],
};
