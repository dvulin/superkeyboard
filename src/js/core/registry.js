(function (SK) {
  "use strict";

  var keyboards = [];
  var languages = [];

  SK.registry = {
    /** Called by keyboard data files. Never throws; does no validation. */
    addKeyboard: function (layout) {
      keyboards.push(layout);
    },

    /** Called by language data files. Never throws; does no validation. */
    addLanguage: function (pack) {
      languages.push(pack);
    },

    /** -> array of layouts in registration order */
    keyboards: function () {
      return keyboards.slice();
    },

    /** -> array of packs in registration order */
    languages: function () {
      return languages.slice();
    },

    /** -> layout | null */
    getKeyboard: function (id) {
      for (var i = 0; i < keyboards.length; i += 1) {
        var layout = keyboards[i];
        if (layout !== null && layout !== undefined && layout.id === id) {
          return layout;
        }
      }
      return null;
    },

    /** -> pack | null */
    getLanguage: function (lang) {
      for (var i = 0; i < languages.length; i += 1) {
        var pack = languages[i];
        if (pack !== null && pack !== undefined && pack.lang === lang) {
          return pack;
        }
      }
      return null;
    }
  };
})(window.SK = window.SK || {});
