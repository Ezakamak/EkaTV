/*
 * Yayın sesi. UE46F8000'de uygulama "Diğer Uygulamalar" sayfasından açılınca yayının sesi gelmiyor;
 * nedenini söyleyen belge yok ve sesin duyulup duyulmadığını bildiren çağrı da yok. Bu yüzden yöntemler
 * tek tek denenir, hangisinin işe yaradığını kullanıcı söyler.
 */
EKA.orsay.sound = (function () {
  var P = EKA.orsay.plugins;

  function number(fn) {
    var r = EKA.util.attempt(fn);
    var n = r.ok ? Number(r.value) : NaN;
    return r.ok && r.value !== null && r.value !== '' && !isNaN(n) && n >= 0 ? n : null;
  }
  /* null: televizyon cevap vermedi. */
  function state() {
    return {
      volume: number(function () { return P.exec('Audio', 'GetVolume'); }),
      user: number(function () { return P.exec('Audio', 'GetUserMute'); }),
      system: number(function () { return P.legacy('AUDIO').GetSystemMute(); })
    };
  }
  function text(s) {
    function v(x) { return x === null ? '?' : String(x); }
    return 'ses ' + v(s.volume) + ', sessiz ' + v(s.user) + '/' + v(s.system) + ', kaynak ' + v(EKA.orsay.video.source());
  }
  function unmute() {
    var a = EKA.util.attempt(function () { return P.exec('Audio', 'SetUserMute', 0); });
    var b = EKA.util.attempt(function () { return P.legacy('AUDIO').SetSystemMute(0); });
    if (!a.ok && !b.ok) { throw new Error(a.error + ' | ' + b.error); }
    return (a.ok ? a.value : a.error) + ' | ' + (b.ok ? b.value : b.error);
  }
  return { state: state, text: text, unmute: unmute };
}());
