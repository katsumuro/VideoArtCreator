const path = require('path');

module.exports = [
  // Main process
  {
    mode: 'development',
    entry: './electron/main.ts',
    target: 'electron-main',
    output: {
      path: path.resolve(__dirname, 'dist/electron'),
      filename: 'main.js',
    },
    resolve: { extensions: ['.ts', '.js'] },
    module: {
      rules: [{ test: /\.ts$/, use: 'ts-loader', exclude: /node_modules/ }],
    },
  },
  // Preload process
  {
    mode: 'development',
    entry: './electron/preload.ts',
    target: 'electron-preload',
    output: {
      path: path.resolve(__dirname, 'dist/electron'),
      filename: 'preload.js',
    },
    resolve: { extensions: ['.ts', '.js'] },
    module: {
      rules: [{ test: /\.ts$/, use: 'ts-loader', exclude: /node_modules/ }],
    },
  },
];
