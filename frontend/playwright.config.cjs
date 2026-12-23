module.exports = {
  workers: 1,
  use: { baseURL: "http://127.0.0.1:18765", channel: "msedge" },
  webServer: [
    {
      command: "..\\.venv\\Scripts\\python.exe test_server.py --local",
      url: "http://127.0.0.1:18763/",
      reuseExistingServer: false,
    },
    {
      command: "..\\.venv\\Scripts\\python.exe test_server.py",
      url: "http://127.0.0.1:18765/",
      reuseExistingServer: false,
    },
    {
      command: "..\\.venv\\Scripts\\python.exe test_server.py --fresh",
      url: "http://127.0.0.1:18764/",
      reuseExistingServer: false,
    },
  ],
};
