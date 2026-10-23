// TRMNL's screenshot plugin GETs the HTML and pastes it into another browser.
// The fragment never arrives, so a credentialed /display request is answered
// with the painted page. The handler lives in a required module: this VM does
// not keep hook-file bindings inside a router callback.
routerUse((e) => require(__hooks + '/lib/display-snap.js').handle(e));
