// Hero HQ asset labels: tag numbers by line of work, and 24 mm QR labels for a Brother P-touch (TZe tape).
// Labels are drawn on a canvas at 360 dpi (2x the printer's 180 dpi). On a computer they print through the
// normal print window sized to the tape; on a phone they are shared/saved as PNGs for the Brother app.
(function(){
  'use strict';
  var LINES = [
    { id:'window',  label:'Window cleaning',     prefix:'WC',   category:'Squeegee' },
    { id:'pw',      label:'Pressure washing',    prefix:'PW',   category:'Pressure Washer' },
    { id:'gutter',  label:'Gutter cleaning',     prefix:'GC',   category:'Gutter Cleaning' },
    { id:'guard',   label:'Gutter guards',       prefix:'GG',   category:'Gutter Guard' },
    { id:'tool',    label:'Tools & equipment',   prefix:'TOOL', category:'Ladder' }
  ];
  // Industry Bold glyph outlines (A–Z, 0–9, hyphen) so the tag prints in the brand font without shipping the font file.
  var IND = {"u":1000,"a":790,"g":{"0":[633,"M429 4L429 4L204 4Q141 4 102-36Q62-75 62-138L62-138L62-582Q62-645 102-685Q141-724 204-724L204-724L429-724Q492-724 532-685Q571-645 571-582L571-582L571-138Q571-75 532-36Q492 4 429 4ZM206-554L206-554L206-166Q206-132 240-132L240-132L393-132Q427-132 427-166L427-166L427-554Q427-588 393-588L393-588L240-588Q206-588 206-554Z"],"1":[411,"M316 0L172 0L172-570L41-524L41-644L202-720L316-720L316 0Z"],"2":[605,"M205-548L205-548L205-502L65-502L65-580Q65-640 107-682Q149-724 209-724L209-724L413-724Q473-724 515-682Q557-640 557-580L557-580L557-454Q557-402 521-369Q484-335 413-310L413-310L241-250Q216-241 209-234Q201-227 201-210L201-210L201-136L559-136L559 0L57 0L57-242Q57-294 94-328Q130-361 201-386L201-386L373-446Q398-455 406-462Q413-469 413-486L413-486L413-548Q413-588 373-588L373-588L245-588Q205-588 205-548Z"],"3":[608,"M50-216L194-216L194-170Q194-130 234-130L234-130L368-130Q408-130 408-170L408-170L408-264Q408-304 360-304L360-304L223-304L223-432L360-432Q382-432 391-441Q400-449 400-472L400-472L400-550Q400-590 360-590L360-590L242-590Q202-590 202-550L202-550L202-504L58-504L58-580Q58-640 100-682Q142-724 202-724L202-724L400-724Q460-724 502-682Q544-640 544-580L544-580L544-476Q544-406 481-368L481-368Q552-333 552-260L552-260L552-140Q552-80 510-38Q468 4 408 4L408 4L194 4Q134 4 92-38Q50-80 50-140L50-140L50-216Z"],"4":[647,"M624-272L624-144L523-144L523 0L383 0L383-144L53-144L23-252L401-720L523-720L523-272L624-272ZM383-507L199-272L383-272L383-507Z"],"5":[631,"M549-720L549-584L216-584L216-397L236-416Q294-471 350-471L350-471L425-471Q485-471 527-429Q569-387 569-327L569-327L569-140Q569-80 527-38Q485 4 425 4L425 4L206 4Q146 4 104-38Q62-80 62-140L62-140L62-217L206-217L206-172Q206-132 246-132L246-132L385-132Q425-132 425-172L425-172L425-303Q425-343 385-343L385-343L336-343Q281-343 236-316L236-316L216-304L72-346L72-720L549-720Z"],"6":[629,"M561-514L417-514L417-548Q417-588 377-588L377-588L246-588Q206-588 206-548L206-548L206-378L226-397Q284-452 340-452L340-452L425-452Q485-452 527-410Q569-368 569-308L569-308L569-140Q569-80 527-38Q485 4 425 4L425 4L206 4Q146 4 104-38Q62-80 62-140L62-140L62-580Q62-640 104-682Q146-724 206-724L206-724L417-724Q477-724 519-682Q561-640 561-580L561-580L561-514ZM226-297L206-285L206-172Q206-132 246-132L246-132L385-132Q425-132 425-172L425-172L425-284Q425-324 385-324L385-324L326-324Q271-324 226-297L226-297Z"],"7":[579,"M554-720L554-610L216 0L58 0L382-584L40-584L40-720L554-720Z"],"8":[620,"M556-580L556-580L556-476Q556-406 493-368L493-368Q564-333 564-260L564-260L564-140Q564-80 522-38Q480 4 420 4L420 4L200 4Q140 4 98-38Q56-80 56-140L56-140L56-260Q56-333 127-368L127-368Q64-406 64-476L64-476L64-580Q64-640 106-682Q148-724 208-724L208-724L412-724Q472-724 514-682Q556-640 556-580ZM372-590L372-590L248-590Q208-590 208-550L208-550L208-472Q208-449 217-441Q226-432 248-432L248-432L372-432Q394-432 403-441Q412-449 412-472L412-472L412-550Q412-590 372-590ZM372-304L372-304L248-304Q200-304 200-264L200-264L200-170Q200-130 240-130L240-130L380-130Q420-130 420-170L420-170L420-264Q420-304 372-304Z"],"9":[629,"M68-206L212-206L212-172Q212-132 252-132L252-132L383-132Q423-132 423-172L423-172L423-346L403-327Q345-272 289-272L289-272L204-272Q144-272 102-314Q60-356 60-416L60-416L60-580Q60-640 102-682Q144-724 204-724L204-724L423-724Q483-724 525-682Q567-640 567-580L567-580L567-140Q567-80 525-38Q483 4 423 4L423 4L212 4Q152 4 110-38Q68-80 68-140L68-140L68-206ZM403-427L423-439L423-548Q423-588 383-588L383-588L244-588Q204-588 204-548L204-548L204-440Q204-400 244-400L244-400L303-400Q358-400 403-427L403-427Z"],"A":[664,"M493 0L446-162L213-162L165 0L16 0L248-720L416-720L648 0L493 0ZM253-298L407-298L331-562L253-298Z"],"B":[649,"M79 0L79-720L443-720Q506-720 546-681Q585-641 585-578L585-578L585-476Q585-406 522-368L522-368Q593-333 593-260L593-260L593-142Q593-79 554-40Q514 0 451 0L451 0L79 0ZM223-586L223-432L407-432Q427-432 434-439Q441-445 441-466L441-466L441-552Q441-586 407-586L407-586L223-586ZM223-304L223-134L415-134Q449-134 449-168L449-168L449-272Q449-292 439-298Q429-304 403-304L403-304L223-304Z"],"C":[623,"M432 4L432 4L204 4Q141 4 102-36Q62-75 62-138L62-138L62-582Q62-645 102-685Q141-724 204-724L204-724L432-724Q495-724 535-685Q574-645 574-582L574-582L574-466L430-466L430-554Q430-588 396-588L396-588L240-588Q206-588 206-554L206-554L206-166Q206-132 240-132L240-132L396-132Q430-132 430-166L430-166L430-254L574-254L574-138Q574-75 535-36Q495 4 432 4Z"],"D":[658,"M79 0L79-720L454-720Q517-720 557-681Q596-641 596-578L596-578L596-142Q596-79 557-40Q517 0 454 0L454 0L79 0ZM223-584L223-136L418-136Q452-136 452-170L452-170L452-550Q452-584 418-584L418-584L223-584Z"],"E":[598,"M79 0L79-720L550-720L550-584L223-584L223-436L488-436L488-300L223-300L223-136L550-136L550 0L79 0Z"],"F":[580,"M223 0L79 0L79-720L550-720L550-584L223-584L223-430L488-430L488-294L223-294L223 0Z"],"G":[642,"M583-488L439-488L439-554Q439-588 405-588L405-588L240-588Q206-588 206-554L206-554L206-166Q206-132 240-132L240-132L405-132Q439-132 439-166L439-166L439-273L307-273L307-403L583-403L583-138Q583-75 544-36Q504 4 441 4L441 4L204 4Q141 4 102-36Q62-75 62-138L62-138L62-582Q62-645 102-685Q141-724 204-724L204-724L441-724Q504-724 544-685Q583-645 583-582L583-582L583-488Z"],"H":[694,"M223 0L79 0L79-720L223-720L223-436L471-436L471-720L615-720L615 0L471 0L471-300L223-300L223 0Z"],"I":[302,"M223 0L79 0L79-720L223-720L223 0Z"],"J":[588,"M376-720L520-720L520-138Q520-75 481-36Q441 4 378 4L378 4L169 4Q106 4 67-36Q27-75 27-138L27-138L27-296L171-296L171-166Q171-132 205-132L205-132L342-132Q376-132 376-166L376-166L376-720Z"],"K":[665,"M650 0L488 0L322-313L221-184L221 0L79 0L79-720L221-720L221-382L470-720L639-720L418-436L650 0Z"],"L":[555,"M79 0L79-720L223-720L223-136L525-136L525 0L79 0Z"],"M":[846,"M609-720L767-720L767 0L631 0L631-480L475-115L371-115L215-480L215 0L79 0L79-720L237-720L423-298L609-720Z"],"N":[713,"M499-229L499-720L634-720L634 0L479 0L214-491L214 0L79 0L79-720L234-720L499-229Z"],"O":[649,"M445 4L445 4L204 4Q141 4 102-36Q62-75 62-138L62-138L62-582Q62-645 102-685Q141-724 204-724L204-724L445-724Q508-724 548-685Q587-645 587-582L587-582L587-138Q587-75 548-36Q508 4 445 4ZM206-554L206-554L206-166Q206-132 240-132L240-132L409-132Q443-132 443-166L443-166L443-554Q443-588 409-588L409-588L240-588Q206-588 206-554Z"],"P":[626,"M79 0L79-720L447-720Q510-720 550-681Q589-641 589-578L589-578L589-396Q589-333 550-294Q510-254 447-254L447-254L223-254L223 0L79 0ZM223-584L223-390L411-390Q445-390 445-424L445-424L445-550Q445-584 411-584L411-584L223-584Z"],"Q":[653,"M204-724L204-724L449-724Q512-724 552-685Q591-645 591-582L591-582L591-138Q591-81 559-44Q527-6 473 2L473 2L507 96L394 96L361 4L204 4Q141 4 102-36Q62-75 62-138L62-138L62-582Q62-645 102-685Q141-724 204-724ZM266-256L379-256L424-133Q447-139 447-166L447-166L447-554Q447-588 413-588L413-588L240-588Q206-588 206-554L206-554L206-166Q206-132 240-132L240-132L311-132L266-256Z"],"R":[650,"M490-273L610 0L455 0L339-267L223-267L223 0L79 0L79-720L446-720Q509-720 549-681Q588-641 588-578L588-578L588-409Q588-358 562-322Q535-286 490-273L490-273ZM444-435L444-435L444-550Q444-584 410-584L410-584L223-584L223-401L410-401Q444-401 444-435Z"],"S":[625,"M555-498L415-498L415-554Q415-588 381-588L381-588L237-588Q203-588 203-554L203-554L203-486Q203-471 211-464Q218-456 237-452L237-452L423-412Q489-397 528-360Q567-323 567-268L567-268L567-138Q567-75 528-36Q488 4 425 4L425 4L201 4Q138 4 99-36Q59-75 59-138L59-138L59-230L199-230L199-166Q199-132 233-132L233-132L389-132Q423-132 423-166L423-166L423-242Q423-257 416-265Q408-272 389-276L389-276L203-316Q137-331 98-368Q59-405 59-460L59-460L59-582Q59-645 99-685Q138-724 201-724L201-724L413-724Q476-724 516-685Q555-645 555-582L555-582L555-498Z"],"T":[570,"M545-720L545-586L357-586L357 0L213 0L213-586L25-586L25-720L545-720Z"],"U":[650,"M438-720L582-720L582-138Q582-75 543-36Q503 4 440 4L440 4L210 4Q147 4 108-36Q68-75 68-138L68-138L68-720L212-720L212-166Q212-132 246-132L246-132L404-132Q438-132 438-166L438-166L438-720Z"],"V":[642,"M464-720L624-720L405 0L237 0L18-720L182-720L321-173L464-720Z"],"W":[908,"M890-720L711 0L575 0L457-474L339 0L197 0L18-720L172-720L270-194L400-720L514-720L644-194L742-720L890-720Z"],"X":[632,"M618 0L450 0L309-237L171 0L14 0L230-369L20-720L188-720L323-494L455-720L612-720L403-360L618 0Z"],"Y":[600,"M372-249L372 0L228 0L228-249L6-720L164-720L300-412L436-720L594-720L372-249Z"],"Z":[598,"M46 0L46-110L370-586L64-586L64-720L552-720L552-610L228-134L550-134L550 0L46 0Z"],"-":[462,"M51-394L411-394L411-264L51-264L51-394Z"]}};
  var MM = 360/25.4, W = Math.round(68*MM), H = Math.round(24*MM);
  var monoImg = null, monoReady = null;

  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function ic(n,s){ return typeof window.hhIcon==='function' ? window.hhIcon(n,s||20) : ''; }

  function nextTag(prefix, tags){
    var re = new RegExp('^'+prefix+'-(\\d+)$','i'), max = 0;
    (tags||[]).forEach(function(t){ var m = re.exec(String(t||'').trim()); if(m) max = Math.max(max, parseInt(m[1],10)); });
    var n = String(max+1); while(n.length<3) n = '0'+n;
    return prefix+'-'+n;
  }
  function knownTags(){
    var tags = [];
    try{ Object.keys(assetBuildInventory()).forEach(function(t){ tags.push(t); }); }catch(e){}
    try{ assetEntries().forEach(function(e){ if(e.tag) tags.push(e.tag); if(e.previousTag) tags.push(e.previousTag); }); }catch(e){}
    return tags;
  }
  function lineFor(id){ for(var i=0;i<LINES.length;i++) if(LINES[i].id===id) return LINES[i]; return null; }
  function qrUrl(tag){ return location.origin + location.pathname + '#asset=' + encodeURIComponent(tag); }

  function loadMono(){
    if(monoReady) return monoReady;
    monoReady = new Promise(function(res){
      var im = new Image(); im.onload = function(){ monoImg = im; res(im); }; im.onerror = function(){ res(null); };
      im.src = 'assets/window-hero-monogram.svg';
    });
    return monoReady;
  }
  // Width of a tag in Industry at a given font size (px); unknown characters fall back to Arial Bold.
  function tagWidth(ctx, tag, size){
    var w = 0, k = size/IND.u;
    for(var i=0;i<tag.length;i++){ var g = IND.g[tag[i]]; if(g) w += g[0]*k; else { ctx.font = '700 '+Math.round(size*.82)+'px Arial'; w += ctx.measureText(tag[i]).width; } }
    return w;
  }
  function drawTag(ctx, tag, x, baseline, size){
    var k = size/IND.u;
    for(var i=0;i<tag.length;i++){
      var g = IND.g[tag[i]];
      if(g){ ctx.save(); ctx.translate(x, baseline); ctx.scale(k,k); ctx.fill(new Path2D(g[1])); ctx.restore(); x += g[0]*k; }
      else { ctx.font = '700 '+Math.round(size*.82)+'px Arial'; ctx.fillText(tag[i], x, baseline); x += ctx.measureText(tag[i]).width; }
    }
  }
  function wrap(ctx, text, maxW, maxLines){
    var words = String(text||'').split(/\s+/).filter(Boolean), lines = [], cur = '';
    words.forEach(function(w){ var t = cur ? cur+' '+w : w; if(ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } });
    if(cur) lines.push(cur);
    var ell = '\u2026', cut = lines.length > maxLines;
    if(cut) lines = lines.slice(0,maxLines);
    return lines.map(function(l, i){
      var end = cut && i === lines.length-1, base = l;
      while(base.length > 1 && ctx.measureText(base + (end ? ell : '')).width > maxW){ base = base.slice(0,-1); end = true; }
      return base + (end ? ell : '');
    });
  }

  async function render(item){
    await loadMono();
    // The QR library (js/vendor/qrcode.js) loads the first time a label is drawn (js/lazy.js).
    if(typeof window.qrcode !== 'function' && window.hqLoadScript) await window.hqLoadScript('js/vendor/qrcode.js');
    var tag = String(item.tag||'').toUpperCase(), c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0,0,W,H); ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
    // QR code (error correction M), square on the left.
    var q = qrcode(0,'M'); q.addData(qrUrl(tag)); q.make();
    var n = q.getModuleCount(), pad = Math.round(1.6*MM), size = H - pad*2, cell = Math.floor(size/n), qs = cell*n, qx = pad, qy = Math.round((H-qs)/2);
    for(var r=0;r<n;r++) for(var col=0;col<n;col++) if(q.isDark(r,col)) ctx.fillRect(qx+col*cell, qy+r*cell, cell, cell);
    // WH monogram on the right.
    var right = W - pad;
    if(monoImg){ var mh = Math.round(14*MM), mw = Math.round(mh*monoImg.naturalWidth/monoImg.naturalHeight); right = W - pad - mw; ctx.drawImage(monoImg, right, Math.round((H-mh)/2), mw, mh); right -= Math.round(2*MM); }
    // Text block: tag, name (up to 2 lines), category.
    var tx = qx + qs + Math.round(2.4*MM), tw = right - tx;
    var ts = Math.round(8.6*MM); while(ts > 40 && tagWidth(ctx, tag, ts) > tw) ts -= 4;
    var cap = ts*0.72;
    ctx.font = '700 '+Math.round(2.9*MM)+'px Arial'; var nameLines = wrap(ctx, item.asset || 'Unnamed asset', tw, 2);
    var nl = Math.round(3.3*MM), cl = Math.round(3.0*MM), gap = Math.round(1.1*MM);
    var cat = item.category && item.category !== 'Other' ? item.category : ((lineFor(item.usedFor)||{}).label || item.category || '');
    var blockH = cap + gap + nameLines.length*nl + (cat ? cl : 0);
    var y = Math.round((H - blockH)/2) + cap;
    drawTag(ctx, tag, tx, y, ts);
    y += gap;
    ctx.font = '700 '+Math.round(2.9*MM)+'px Arial';
    nameLines.forEach(function(l){ y += nl; ctx.fillText(l, tx, y - Math.round(.7*MM)); });
    if(cat){ ctx.font = '400 '+Math.round(2.5*MM)+'px Arial'; y += cl; ctx.fillText(wrap(ctx, cat, tw, 1)[0], tx, y - Math.round(.6*MM)); }
    return c;
  }

  function toast(msg, color){ if(typeof pwShowToast==='function') pwShowToast(msg, color||'green'); }
  function blobOf(c){ return new Promise(function(res){ c.toBlob(res, 'image/png'); }); }

  async function print(items){
    if(!items.length) return;
    var urls = [];
    for(var i=0;i<items.length;i++) urls.push((await render(items[i])).toDataURL('image/png'));
    var f = document.createElement('iframe');
    f.setAttribute('aria-hidden','true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    var d = f.contentDocument;
    d.open();
    d.write('<!doctype html><html><head><title>Hero HQ labels</title><style>@page{size:68mm 24mm;margin:0}html,body{margin:0;padding:0}img{display:block;width:68mm;height:24mm;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}</style></head><body>'
      + urls.map(function(u){ return '<img src="'+u+'" alt="">'; }).join('') + '</body></html>');
    d.close();
    var imgs = d.images, left = imgs.length;
    function go(){ try{ f.contentWindow.focus(); f.contentWindow.print(); }catch(e){} setTimeout(function(){ f.remove(); }, 60000); }
    if(!left) return go();
    Array.prototype.forEach.call(imgs, function(im){ if(im.complete){ if(--left===0) go(); } else im.onload = im.onerror = function(){ if(--left===0) go(); }; });
  }

  async function share(items){
    if(!items.length) return;
    var files = [];
    for(var i=0;i<items.length;i++){
      var b = await blobOf(await render(items[i]));
      files.push(new File([b], String(items[i].tag||'label').toUpperCase().replace(/[^A-Z0-9-]+/g,'-')+'-label.png', { type:'image/png' }));
    }
    if(navigator.canShare && navigator.share && navigator.canShare({ files: files })){
      try{ await navigator.share({ files: files, title: 'Hero HQ labels' }); return; }
      catch(e){ if(e && e.name === 'AbortError') return; }
    }
    files.forEach(function(file, i){
      setTimeout(function(){
        var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
        document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      }, i*350);
    });
    toast(files.length === 1 ? 'Label saved' : files.length+' labels saved');
  }

  function dialog(id){
    var d = document.getElementById(id);
    if(!d){
      d = document.createElement('div'); d.id = id; d.className = 'sa-dialog hq-label-dialog'; d.hidden = true;
      d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true');
      d.addEventListener('click', function(e){ if(e.target === d) close(id); });
      d.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(id); });
      document.body.appendChild(d);
    }
    return d;
  }
  function close(id){ var d = document.getElementById(id); if(d){ d.hidden = true; if(!document.querySelector('.sa-dialog:not([hidden])')) document.body.classList.remove('sa-dialog-open'); } }
  function show(d){ d.hidden = false; document.body.classList.add('sa-dialog-open'); setTimeout(function(){ var b = d.querySelector('.btn-primary'); if(b) b.focus(); }, 60); }
  function head(title, id){ return '<div class="sa-dialog-head"><h5>'+esc(title)+'</h5><button type="button" class="m-icon-btn" aria-label="Close" onclick="HHLabels.close(\''+id+'\')">'+ic('x',22)+'</button></div>'; }
  function actions(){
    return '<div class="hq-label-actions"><button type="button" class="btn-primary" data-act="print">'+ic('document',18)+'<span>Print</span></button>'
      + '<button type="button" class="btn-secondary" data-act="share">'+ic('send',18)+'<span>Share / Save</span></button></div>'
      + '<p class="hq-label-tip">Brother P-touch, 24 mm TZe tape. On a computer choose the Brother printer; on a phone, share to the Brother app.</p>';
  }

  var current = [];
  async function open(items){
    current = (items||[]).filter(function(i){ return i && i.tag; });
    if(!current.length) return;
    var d = dialog('hq-label-dialog');
    d.innerHTML = '<div class="sa-dialog-card">'+head(current.length===1 ? 'Label \u00b7 '+String(current[0].tag).toUpperCase() : current.length+' labels','hq-label-dialog')
      + '<div class="sa-dialog-body"><div class="hq-label-previews"></div>'+actions()+'</div></div>';
    d.querySelector('[data-act=print]').onclick = function(){ print(current); };
    d.querySelector('[data-act=share]').onclick = function(){ share(current); };
    show(d);
    var box = d.querySelector('.hq-label-previews');
    for(var i=0;i<current.length && i<12;i++){ var c = await render(current[i]); var im = new Image(); im.src = c.toDataURL('image/png'); im.alt = 'Label '+current[i].tag; im.className = 'hq-label-img'; box.appendChild(im); }
    if(current.length > 12){ var more = document.createElement('p'); more.className = 'hq-label-tip'; more.textContent = '+ '+(current.length-12)+' more'; box.appendChild(more); }
  }

  // Batch picker: tick tools (or a whole category) and print them all.
  var picked = {};
  function inventoryList(){ try{ return Object.values(assetBuildInventory()).filter(function(i){ return i.status !== 'Retired'; }).sort(function(a,b){ return a.tag.localeCompare(b.tag); }); }catch(e){ return []; } }
  function openBatch(){
    picked = {};
    var d = dialog('hq-label-batch'), cats = {};
    inventoryList().forEach(function(i){ if(i.category) cats[i.category] = 1; });
    d.innerHTML = '<div class="sa-dialog-card hq-batch-card">'+head('Print labels','hq-label-batch')
      + '<div class="sa-dialog-body"><div class="hq-batch-tools">'
      + '<div class="sa-search"><span>'+ic('search',18)+'</span><input class="field-input" type="search" id="hq-batch-q" placeholder="Search tools" aria-label="Search tools"></div>'
      + '<select class="field-input" id="hq-batch-cat" aria-label="Category"><option value="">All categories</option>'+Object.keys(cats).sort().map(function(c){ return '<option>'+esc(c)+'</option>'; }).join('')+'</select></div>'
      + '<label class="hq-batch-all"><input type="checkbox" id="hq-batch-all"> <span>Select all shown</span></label>'
      + '<div class="hq-batch-list" id="hq-batch-list"></div>'
      + '<div class="hq-batch-foot"><span id="hq-batch-count">0 selected</span><button type="button" class="btn-primary" id="hq-batch-go" disabled>Preview labels</button></div></div></div>';
    d.querySelector('#hq-batch-q').oninput = renderBatch;
    d.querySelector('#hq-batch-cat').onchange = renderBatch;
    d.querySelector('#hq-batch-all').onchange = function(e){ shown().forEach(function(i){ if(e.target.checked) picked[i.tag] = 1; else delete picked[i.tag]; }); renderBatch(); };
    d.querySelector('#hq-batch-go').onclick = function(){ var inv = inventoryList().filter(function(i){ return picked[i.tag]; }); close('hq-label-batch'); open(inv); };
    renderBatch(); show(d);
  }
  function shown(){
    var q = ((document.getElementById('hq-batch-q')||{}).value||'').trim().toLowerCase(), cat = (document.getElementById('hq-batch-cat')||{}).value||'';
    return inventoryList().filter(function(i){ return (!cat || i.category === cat) && (!q || (i.tag+' '+i.asset+' '+i.category).toLowerCase().indexOf(q) >= 0); });
  }
  function renderBatch(){
    var list = document.getElementById('hq-batch-list'); if(!list) return;
    var rows = shown();
    list.innerHTML = rows.length ? rows.map(function(i){
      return '<label class="hq-batch-row"><input type="checkbox" data-tag="'+esc(i.tag)+'"'+(picked[i.tag]?' checked':'')+'><span><strong>'+esc(i.tag)+'</strong><small>'+esc(i.asset||'Unnamed asset')+(i.category?' \u00b7 '+esc(i.category):'')+'</small></span></label>';
    }).join('') : '<div class="m-empty"><strong>No matching tools</strong><span>Try another search or category.</span></div>';
    list.querySelectorAll('input[data-tag]').forEach(function(cb){ cb.onchange = function(){ if(cb.checked) picked[cb.dataset.tag] = 1; else delete picked[cb.dataset.tag]; count(); }; });
    var all = document.getElementById('hq-batch-all'); if(all) all.checked = rows.length > 0 && rows.every(function(i){ return picked[i.tag]; });
    count();
  }
  function count(){
    var n = Object.keys(picked).length, el = document.getElementById('hq-batch-count'), b = document.getElementById('hq-batch-go');
    if(el) el.textContent = n+' selected'; if(b){ b.disabled = !n; b.textContent = n ? 'Preview '+n+' label'+(n===1?'':'s') : 'Preview labels'; }
  }

  window.HHLabels = { LINES:LINES, nextTag:nextTag, knownTags:knownTags, lineFor:lineFor, render:render, print:print, share:share, open:open, openBatch:openBatch, close:close };
})();
