(function (PLUGIN_ID) {
  "use strict";

  var pads = window.SignatureCore.parseConfig(kintone.plugin.app.getConfig(PLUGIN_ID) || {});
  if (!pads.length) return;

  var api = {
    appId: function () { return kintone.app.getId(); },
    recordId: function () { return kintone.app.record.getId(); },
    hideField: function (code) { kintone.app.record.setFieldShown(code, false); },
  };

  // Edit screen only — the pad queues its signature for the record's own save.
  kintone.events.on("app.record.edit.show", function (event) {
    pads.forEach(function (pad) {
      window.SignatureCore.mount(kintone.app.record.getSpaceElement(pad.spaceId), pad, api);
      // Every attachment field named in the settings is plugin-owned: the user
      // adds a file with "Save signature" and removes it with "Delete".
      var field = event.record[pad.attachmentField];
      if (field) field.disabled = true;
    });
    return event;
  });

  // The record is already saved here, so attaching now cannot collide with the
  // form's revision. Returning the promise makes Kintone wait for the write.
  kintone.events.on("app.record.edit.submit.success", function (event) {
    return window.SignatureCore.flush(api, pads) || event;
  });

  // Re-read the record if a signature was attached after the save.
  kintone.events.on("app.record.detail.show", function (event) {
    if (window.SignatureCore.takeReloadFlag(kintone.app.getId(), kintone.app.record.getId())) {
      window.location.reload();
    }
    return event;
  });
})(kintone.$PLUGIN_ID);
