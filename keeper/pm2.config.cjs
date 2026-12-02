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
  ],
};
