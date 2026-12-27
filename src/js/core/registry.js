(function (SK) {
  "use strict";

  var keyboards = [];
  var languages = [];
  var texts = [];

  SK.registry = {
    /** Called by keyboard data files. Never throws; does no validation. */
    addKeyboard: function (layout) {
      keyboards.push(layout);
    },

    /** Called by language data files. Never throws; does no validation. */
    addLanguage: function (pack) {
      languages.push(pack);
    },

    /** Called by texts data files with an array of {name, text}. Never throws; does no validation. */
    addTexts: function (list) {
      if (list !== null && typeof list === "object" && Array.isArray(list)) {
        for (var i = 0; i < list.length; i += 1) {
          texts.push(list[i]);
        }
      }
    },

    /** -> array of layouts in registration order */
    keyboards: function () {
      return keyboards.slice();
    },

    /** -> array of packs in registration order */
    languages: function () {
      return languages.slice();
    },

    /** -> array of all registered {name, text} in registration order */
    texts: function () {
      return texts.slice();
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
