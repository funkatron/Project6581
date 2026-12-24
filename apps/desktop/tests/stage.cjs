// Stage the app once before the desktop smoke tests, as `npm start` does.
module.exports = async () => {
  const {stageApp} = await import('../../../scripts/stage-app.mjs');
  stageApp({out: 'apps/desktop/app-web', channel: 'desktop'});
};
