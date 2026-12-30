// Dark theme from 8 PM to 7 AM. The backlight follows the light sensor separately (Android does that).
(function () {
  'use strict';
  var App = window.App;
  var FROM = 20, TO = 7; // hours

  function apply() {
    var h = App.now().getHours();
    // The night dashboard is a colour filter over the light theme; inverting the dark one would glare.
    var dark = App.mode !== 'nightdash' && (h >= FROM || h < TO);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }
  ['ready', 'minute', 'time', 'data', 'mode'].forEach(function (e) { App.on(e, apply); });
})();
