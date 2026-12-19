/*******************************************************************************
 *  LANDSAT 8/9 SURFACE-WATER & BUILT-UP EXPLORER  (Google Earth Engine app)
 *  ---------------------------------------------------------------------------
 *  Author    : Charan Bhattarai
 *  Version   : 1.0.0  (2026-12-20)
 *  License   : MIT
 *  Repository: https://github.com/YOUR-USERNAME/gee-landsat-water-builtup-explorer
 *  ---------------------------------------------------------------------------
 *  Open data : LANDSAT/LC08/C02/T1_L2 + LANDSAT/LC09/C02/T1_L2 (USGS, public)
 *  Indices   : NDWI, MNDWI, NDBI, NDVI, BUI (NDBI - NDVI), LST (deg C)
 *  Analysis  : rule-based land-cover (water / built-up / vegetation / other),
 *              area statistics, index statistics, LST per class,
 *              histogram, scene-level time series, click inspector
 *  Outputs   : interactive layers + legends + charts + Drive exports
 *
 *  HOW TO USE
 *  1. Draw / import your study area and name the import  AOI
 *     (Geometry, Feature or FeatureCollection all work).
 *     If no AOI import exists, a default demo area is used.
 *  2. Paste this script, press Run, then change parameters in the left panel
 *     and press "Run analysis".
 *  3. Exports appear in the Tasks tab -> click RUN.
 ******************************************************************************/

// =============================================================================
// 0. STUDY AREA
// =============================================================================
var DEFAULT_AOI = ee.Geometry.Rectangle([90.25, 23.65, 90.55, 23.95]);   // demo only

var aoiSource = (typeof AOI !== 'undefined') ? AOI : DEFAULT_AOI;
var aoi;
if (aoiSource instanceof ee.FeatureCollection || aoiSource instanceof ee.Feature) {
  aoi = aoiSource.geometry();
} else {
  aoi = ee.Geometry(aoiSource);
}

// =============================================================================
// 1. CONFIGURATION (defaults for the UI controls)
// =============================================================================
var CONFIG = {
  start: '2025-01-01',
  end: '2025-12-31',
  cloud: 20,              // max scene-level cloud cover (%)
  reducer: 'median',      // composite reducer
  waterIndex: 'MNDWI',    // index used for the water class
  waterThr: 0.0,          // water  : index  >  thr
  ndbiThr: 0.0,           // built  : NDBI   >  thr
  builtNdviMax: 0.2,      // built  : NDVI   <  thr
  vegThr: 0.3,            // veg    : NDVI   >  thr
  statScale: 60,          // metres, used for stats and charts (exports use 30 m)
  exportScale: 30
};

var INDEX_NAMES = ['NDWI', 'MNDWI', 'NDBI', 'NDVI', 'BUI', 'LST'];

var INDEX_META = {
  NDWI:  { label: 'NDWI  (Green - NIR)/(Green + NIR)',
           vis: { min: -1, max: 1, palette: ['brown', 'white', 'blue'] } },
  MNDWI: { label: 'MNDWI (Green - SWIR1)/(Green + SWIR1)',
           vis: { min: -1, max: 1, palette: ['brown', 'white', 'blue'] } },
  NDBI:  { label: 'NDBI  (SWIR1 - NIR)/(SWIR1 + NIR)',
           vis: { min: -1, max: 1,
                  palette: ['darkblue', 'blue', 'cyan', 'yellow', 'orange', 'red', 'darkred'] } },
  NDVI:  { label: 'NDVI  (NIR - Red)/(NIR + Red)',
           vis: { min: -0.2, max: 0.9,
                  palette: ['#d73027', '#fc8d59', '#fee08b', '#d9ef8b', '#91cf60', '#1a9850'] } },
  BUI:   { label: 'BUI   (NDBI - NDVI)',
           vis: { min: -1, max: 1,
                  palette: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c'] } },
  LST:   { label: 'LST   Land surface temp. (deg C)',
           vis: { min: 15, max: 45,
                  palette: ['#040274', '#307ef3', '#30c8e2', '#86e26f', '#ffd611', '#ff7d00', '#ff0000'] } }
};

var CLASS_NAMES  = ['Water', 'Built-up', 'Vegetation', 'Bare / other'];
var CLASS_COLORS = ['#1f78b4', '#e31a1c', '#33a02c', '#d9c58a'];

// =============================================================================
// 2. DATA PREPARATION  (cloud mask, scaling, indices)
// =============================================================================
function prep(img) {
  // Cloud / shadow / cirrus / dilated-cloud mask from QA_PIXEL
  var qa = img.select('QA_PIXEL');
  var clear = qa.bitwiseAnd(1 << 1).eq(0)      // dilated cloud
      .and(qa.bitwiseAnd(1 << 2).eq(0))        // cirrus
      .and(qa.bitwiseAnd(1 << 3).eq(0))        // cloud
      .and(qa.bitwiseAnd(1 << 4).eq(0));       // cloud shadow
  var unsaturated = img.select('QA_RADSAT').eq(0);

  // Collection 2 Level-2 scale factors
  var optical = img
      .select(['SR_B2', 'SR_B3', 'SR_B4', 'SR_B5', 'SR_B6', 'SR_B7'],
              ['BLUE', 'GREEN', 'RED', 'NIR', 'SWIR1', 'SWIR2'])
      .multiply(0.0000275).add(-0.2).clamp(0, 1);
  var lst = img.select('ST_B10').multiply(0.00341802).add(149.0)
      .subtract(273.15).rename('LST');

  return optical.addBands(lst)
      .updateMask(clear).updateMask(unsaturated)
      .copyProperties(img, ['system:time_start']);
}

function addIndices(img) {
  var ndwi  = img.normalizedDifference(['GREEN', 'NIR']).rename('NDWI');
  var mndwi = img.normalizedDifference(['GREEN', 'SWIR1']).rename('MNDWI');
  var ndbi  = img.normalizedDifference(['SWIR1', 'NIR']).rename('NDBI');
  var ndvi  = img.normalizedDifference(['NIR', 'RED']).rename('NDVI');
  var bui   = ndbi.subtract(ndvi).rename('BUI');
  return img.addBands([ndwi, mndwi, ndbi, ndvi, bui]);
}

function buildCollection(p) {
  var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
  var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
  return l8.merge(l9)
      .filterBounds(aoi)
      .filterDate(p.start, p.end)
      .filter(ee.Filter.lt('CLOUD_COVER', p.cloud))
      .map(prep)
      .map(addIndices);
}

function makeComposite(col, p) {
  var comp = (p.reducer === 'mean') ? col.mean() : col.median();
  var obs = col.select('NDWI').count().rename('OBS');     // valid observations
  return comp.addBands(obs).clip(aoi);
}

// =============================================================================
// 3. RULE-BASED CLASSIFICATION
// =============================================================================
function classify(comp, p) {
  var water = comp.select(p.waterIndex).gt(p.waterThr).unmask(0);
  var built = comp.select('NDBI').gt(p.ndbiThr)
      .and(comp.select('NDVI').lt(p.builtNdviMax)).unmask(0)
      .and(water.not());
  var veg = comp.select('NDVI').gt(p.vegThr).unmask(0)
      .and(water.not()).and(built.not());
  var valid = comp.select('NDVI').mask();

  return ee.Image(4)
      .where(veg, 3)
      .where(built, 2)
      .where(water, 1)
      .rename('CLASS')
      .updateMask(valid)
      .toByte();
}

// =============================================================================
// 4. USER INTERFACE
// =============================================================================
var state = null;               // holds the last computed products
var indexLayers = [];

ui.root.clear();
var map = ui.Map();
var panel = ui.Panel({ style: { width: '420px', padding: '10px' } });
ui.root.add(panel);
ui.root.add(map);
map.setOptions('HYBRID');
map.style().set('cursor', 'crosshair');
map.setControlVisibility({ all: true, mapTypeControl: true, layerList: true });

// ---- small style helpers ----------------------------------------------------
var S = {
  title:   { fontSize: '22px', fontWeight: 'bold', color: '#0b3d91', margin: '0 0 2px 0' },
  sub:     { fontSize: '12px', color: '#666', margin: '0 0 8px 0' },
  h:       { fontSize: '15px', fontWeight: 'bold', color: '#222', margin: '14px 0 4px 0',
             border: '0 0 1px 0' },
  lbl:     { fontSize: '12px', color: '#444', margin: '4px 0 0 0' },
  note:    { fontSize: '11px', color: '#888', margin: '2px 0' },
  status:  { fontSize: '12px', color: '#0b3d91', fontWeight: 'bold', margin: '6px 0' }
};

function header(text) { return ui.Label(text, S.h); }
function labelled(text, widget) {
  return ui.Panel([ui.Label(text, S.lbl), widget]);
}
function swatchRow(color, text) {
  return ui.Panel([
    ui.Label('', { backgroundColor: color, padding: '7px', margin: '3px 8px 3px 0' }),
    ui.Label(text, { fontSize: '12px', margin: '3px 0' })
  ], ui.Panel.Layout.flow('horizontal'));
}
function fmt(x, d) {
  return (x === null || x === undefined || isNaN(x)) ? 'n/a' : Number(x).toFixed(d === undefined ? 3 : d);
}

// ---- header -----------------------------------------------------------------
panel.add(ui.Label('Water & Built-up Explorer', S.title));
panel.add(ui.Label('Landsat 8/9 Collection 2 Level-2 (USGS, open data). ' +
    'Cloud-masked composites -> indices -> classification -> statistics.', S.sub));

// ---- 4.1 time & quality -----------------------------------------------------
panel.add(header('1. Time window & image quality'));
var startBox = ui.Textbox({ value: CONFIG.start, style: { width: '120px' } });
var endBox   = ui.Textbox({ value: CONFIG.end,   style: { width: '120px' } });
panel.add(ui.Panel([
  ui.Panel([ui.Label('Start (YYYY-MM-DD)', S.lbl), startBox]),
  ui.Panel([ui.Label('End (YYYY-MM-DD)', S.lbl), endBox])
], ui.Panel.Layout.flow('horizontal')));

var cloudSlider = ui.Slider({ min: 0, max: 100, value: CONFIG.cloud, step: 5,
                              style: { stretch: 'horizontal' } });
panel.add(labelled('Max scene cloud cover (%)', cloudSlider));

var reducerSelect = ui.Select({ items: ['median', 'mean'], value: CONFIG.reducer });
panel.add(labelled('Composite method', reducerSelect));

// ---- 4.2 classification parameters -----------------------------------------
panel.add(header('2. Classification parameters'));
var waterIndexSelect = ui.Select({ items: ['MNDWI', 'NDWI'], value: CONFIG.waterIndex });
panel.add(labelled('Water index', waterIndexSelect));

var waterSlider = ui.Slider({ min: -0.5, max: 0.5, value: CONFIG.waterThr, step: 0.01,
                              style: { stretch: 'horizontal' } });
panel.add(labelled('Water threshold  (index > value)', waterSlider));

var ndbiSlider = ui.Slider({ min: -0.4, max: 0.4, value: CONFIG.ndbiThr, step: 0.01,
                             style: { stretch: 'horizontal' } });
panel.add(labelled('Built-up: NDBI >', ndbiSlider));

var builtNdviSlider = ui.Slider({ min: 0, max: 0.6, value: CONFIG.builtNdviMax, step: 0.01,
                                  style: { stretch: 'horizontal' } });
panel.add(labelled('Built-up: NDVI <', builtNdviSlider));

var vegSlider = ui.Slider({ min: 0, max: 0.8, value: CONFIG.vegThr, step: 0.01,
                            style: { stretch: 'horizontal' } });
panel.add(labelled('Vegetation: NDVI >', vegSlider));

var statScaleSlider = ui.Slider({ min: 30, max: 500, value: CONFIG.statScale, step: 10,
                                  style: { stretch: 'horizontal' } });
panel.add(labelled('Analysis scale for stats/charts (m)  - raise for large AOIs', statScaleSlider));

var tsCheck   = ui.Checkbox('Scene time-series chart (slower)', true);
var histCheck = ui.Checkbox('Histogram of displayed index', true);
panel.add(tsCheck);
panel.add(histCheck);

// ---- 4.3 display ------------------------------------------------------------
panel.add(header('3. Display'));
var indexSelect = ui.Select({
  items: INDEX_NAMES.map(function (n) { return { label: INDEX_META[n].label, value: n }; }),
  value: 'NDWI',
  onChange: function () { render(); updateHistogram(); }
});
panel.add(labelled('Index layer shown on map', indexSelect));

var opacitySlider = ui.Slider({
  min: 0, max: 1, value: 1, step: 0.05, style: { stretch: 'horizontal' },
  onChange: function (v) { indexLayers.forEach(function (l) { l.setOpacity(v); }); }
});
panel.add(labelled('Layer opacity', opacitySlider));

// ---- run / export -----------------------------------------------------------
var runButton = ui.Button({
  label: 'Run analysis', onClick: run,
  style: { stretch: 'horizontal', color: '#0b3d91', fontWeight: 'bold' }
});
panel.add(runButton);
var statusLabel = ui.Label('Ready.', S.status);
panel.add(statusLabel);

panel.add(header('4. Export (to Google Drive)'));
panel.add(ui.Panel([
  ui.Button({ label: 'Indices stack (GeoTIFF)', onClick: exportIndices }),
  ui.Button({ label: 'Class map (GeoTIFF)', onClick: exportClasses })
], ui.Panel.Layout.flow('horizontal')));

// ---- pixel inspector & results ---------------------------------------------
panel.add(header('Click-on-map inspector'));
var inspectorLabel = ui.Label('Click anywhere on the map to read pixel values.', S.note);
panel.add(inspectorLabel);

var resultsPanel = ui.Panel();
panel.add(resultsPanel);

// ---- map legend (bottom-left) ----------------------------------------------
var legendPanel = ui.Panel({
  style: { position: 'bottom-left', padding: '8px 12px', backgroundColor: 'rgba(255,255,255,0.9)' }
});
map.add(legendPanel);

function updateLegend() {
  var sel = indexSelect.getValue();
  var vis = INDEX_META[sel].vis;
  legendPanel.clear();
  legendPanel.add(ui.Label(sel + (sel === 'LST' ? ' (deg C)' : ''), { fontWeight: 'bold', margin: '0 0 4px 0' }));
  legendPanel.add(ui.Thumbnail({
    image: ee.Image.pixelLonLat().select(0),
    params: { bbox: [0, 0, 1, 0.1], dimensions: '200x12', format: 'png',
              min: 0, max: 1, palette: vis.palette },
    style: { stretch: 'horizontal', margin: '0 0 2px 0' }
  }));
  var mid = (vis.min + vis.max) / 2;
  legendPanel.add(ui.Panel([
    ui.Label(String(vis.min), { margin: '0 0 0 2px', fontSize: '11px' }),
    ui.Label(String(mid), { margin: '0 0 0 70px', fontSize: '11px' }),
    ui.Label(String(vis.max), { margin: '0 0 0 70px', fontSize: '11px' })
  ], ui.Panel.Layout.flow('horizontal')));
  legendPanel.add(ui.Label('Land-cover classes', { fontWeight: 'bold', margin: '8px 0 2px 0' }));
  for (var i = 0; i < CLASS_NAMES.length; i++) {
    legendPanel.add(swatchRow(CLASS_COLORS[i], CLASS_NAMES[i]));
  }
}

// =============================================================================
// 5. PARAMETER READING
// =============================================================================
function readParams() {
  var re = /^\d{4}-\d{2}-\d{2}$/;
  var s = startBox.getValue(), e = endBox.getValue();
  if (!re.test(s) || !re.test(e)) {
    setStatus('Dates must be formatted YYYY-MM-DD.', true);
    return null;
  }
  if (s >= e) {
    setStatus('Start date must be earlier than end date.', true);
    return null;
  }
  return {
    start: s, end: e,
    cloud: cloudSlider.getValue(),
    reducer: reducerSelect.getValue(),
    waterIndex: waterIndexSelect.getValue(),
    waterThr: waterSlider.getValue(),
    ndbiThr: ndbiSlider.getValue(),
    builtNdviMax: builtNdviSlider.getValue(),
    vegThr: vegSlider.getValue(),
    statScale: statScaleSlider.getValue(),
    showTs: tsCheck.getValue(),
    showHist: histCheck.getValue()
  };
}

function setStatus(msg, isError) {
  statusLabel.setValue(msg);
  statusLabel.style().set('color', isError ? '#b00020' : '#0b3d91');
}

// =============================================================================
// 6. MAIN WORKFLOW
// =============================================================================
function run() {
  var p = readParams();
  if (!p) { return; }
  setStatus('Searching Landsat scenes ...');
  resultsPanel.clear();

  var col = buildCollection(p);
  col.size().evaluate(function (n, err) {
    if (err) { setStatus('Error: ' + err, true); return; }
    if (!n) {
      setStatus('No scenes found. Widen the dates or raise the cloud limit.', true);
      return;
    }
    setStatus(n + ' scenes found. Building composite and indices ...');

    var comp = makeComposite(col, p);
    var classes = classify(comp, p);
    state = { p: p, col: col, comp: comp, classes: classes, n: n };

    map.centerObject(aoi);
    render();
    analyse();
    setStatus('Done: ' + n + ' scenes, ' + p.start + ' to ' + p.end + '.');
  });
}

// =============================================================================
// 7. MAP RENDERING
// =============================================================================
function render() {
  if (!state) { return; }
  var sel = indexSelect.getValue();
  map.layers().reset([]);
  indexLayers = [];

  var comp = state.comp, classes = state.classes;

  map.layers().add(ui.Map.Layer(comp,
      { bands: ['RED', 'GREEN', 'BLUE'], min: 0.0, max: 0.3, gamma: 1.2 },
      'True colour', false));

  INDEX_NAMES.forEach(function (name) {
    var layer = ui.Map.Layer(comp.select(name), INDEX_META[name].vis, name, name === sel,
                             opacitySlider.getValue());
    indexLayers.push(layer);
    map.layers().add(layer);
  });

  map.layers().add(ui.Map.Layer(classes, { min: 1, max: 4, palette: CLASS_COLORS },
      'Land-cover classes', false));
  map.layers().add(ui.Map.Layer(classes.eq(1).selfMask(), { palette: ['#1f78b4'] },
      'Water mask', false));
  map.layers().add(ui.Map.Layer(classes.eq(2).selfMask(), { palette: ['#e31a1c'] },
      'Built-up mask', false));
  map.layers().add(ui.Map.Layer(comp.select('OBS'),
      { min: 1, max: 20, palette: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
      'Valid observations (count)', false));

  var outline = ee.Image().byte().paint({
    featureCollection: ee.FeatureCollection([ee.Feature(aoi)]), color: 1, width: 2 });
  map.layers().add(ui.Map.Layer(outline, { palette: ['yellow'] }, 'AOI outline', true));

  updateLegend();
}

// =============================================================================
// 8. ANALYSIS (statistics + charts)
// =============================================================================
function analyse() {
  var p = state.p, comp = state.comp, classes = state.classes;
  resultsPanel.clear();
  resultsPanel.add(header('Results'));

  // --- 8.1 area per class -----------------------------------------------------
  var areaImg = ee.Image.pixelArea().divide(1e6).addBands(classes);
  areaImg.reduceRegion({
    reducer: ee.Reducer.sum().group({ groupField: 1, groupName: 'class' }),
    geometry: aoi, scale: p.statScale, maxPixels: 1e13, bestEffort: true
  }).evaluate(function (res, err) {
    if (err || !res) { resultsPanel.add(ui.Label('Area statistics failed: ' + err, S.note)); return; }
    var groups = res.groups || [];
    var total = 0;
    groups.forEach(function (g) { total += g.sum; });

    resultsPanel.add(ui.Label('Land-cover area (km2)', { fontWeight: 'bold', margin: '6px 0 2px 0' }));
    var table = [['Class', 'Area (km2)']], colors = [];
    groups.forEach(function (g) {
      var i = g['class'] - 1;
      table.push([CLASS_NAMES[i], g.sum]);
      colors.push(CLASS_COLORS[i]);
      resultsPanel.add(swatchRow(CLASS_COLORS[i],
          CLASS_NAMES[i] + ':  ' + fmt(g.sum, 2) + ' km2  (' + fmt(100 * g.sum / total, 1) + ' %)'));
    });
    var pie = new ui.Chart(table, 'PieChart', {
      title: 'Land-cover share', colors: colors, pieHole: 0.45,
      legend: { position: 'right' }, chartArea: { width: '90%' }
    });
    pie.style().set({ height: '230px', stretch: 'horizontal' });
    resultsPanel.add(pie);
  });

  // --- 8.2 index statistics ---------------------------------------------------
  var rd = ee.Reducer.mean()
      .combine({ reducer2: ee.Reducer.stdDev(), sharedInputs: true })
      .combine({ reducer2: ee.Reducer.minMax(), sharedInputs: true });
  comp.select(INDEX_NAMES).reduceRegion({
    reducer: rd, geometry: aoi, scale: p.statScale, maxPixels: 1e13, bestEffort: true
  }).evaluate(function (r, err) {
    if (err || !r) { return; }
    resultsPanel.add(ui.Label('Index statistics over AOI', { fontWeight: 'bold', margin: '10px 0 2px 0' }));
    INDEX_NAMES.forEach(function (n) {
      resultsPanel.add(ui.Label(
          n + ':  mean ' + fmt(r[n + '_mean'], 3) + '  |  sd ' + fmt(r[n + '_stdDev'], 3) +
          '  |  range [' + fmt(r[n + '_min'], 2) + ', ' + fmt(r[n + '_max'], 2) + ']',
          { fontSize: '12px', margin: '1px 0' }));
    });
  });

  // --- 8.3 mean LST per class (urban heat insight) ----------------------------
  comp.select('LST').addBands(classes).reduceRegion({
    reducer: ee.Reducer.mean().group({ groupField: 1, groupName: 'class' }),
    geometry: aoi, scale: p.statScale, maxPixels: 1e13, bestEffort: true
  }).evaluate(function (r, err) {
    if (err || !r || !r.groups) { return; }
    resultsPanel.add(ui.Label('Mean land surface temperature by class (deg C)',
        { fontWeight: 'bold', margin: '10px 0 2px 0' }));
    var table = [['Class', 'LST (deg C)', { role: 'style' }]];
    r.groups.forEach(function (g) {
      var i = g['class'] - 1;
      table.push([CLASS_NAMES[i], g.mean, CLASS_COLORS[i]]);
    });
    var bar = new ui.Chart(table, 'ColumnChart', {
      legend: { position: 'none' }, vAxis: { title: 'deg C' }, hAxis: { title: '' }
    });
    bar.style().set({ height: '200px', stretch: 'horizontal' });
    resultsPanel.add(bar);
  });

  // --- 8.4 time series --------------------------------------------------------
  if (p.showTs) {
    var tsScale = Math.max(p.statScale, 100);
    var tsFc = state.col.select(['NDWI', 'NDBI', 'NDVI']).map(function (img) {
      var stats = img.reduceRegion({
        reducer: ee.Reducer.mean(), geometry: aoi, scale: tsScale,
        maxPixels: 1e13, bestEffort: true      // avoids "Too many pixels" on big AOIs
      });
      return ee.Feature(null, stats).set('system:time_start', img.get('system:time_start'));
    }).filter(ee.Filter.notNull(['NDWI', 'NDBI', 'NDVI']));

    var ts = ui.Chart.feature.byFeature(tsFc, 'system:time_start', ['NDWI', 'NDBI', 'NDVI'])
      .setChartType('LineChart')
      .setOptions({
        title: 'AOI-mean indices per scene',
        vAxis: { title: 'Index value' }, hAxis: { title: 'Date' },
        lineWidth: 1, pointSize: 3,
        series: { 0: { color: '#1f78b4' }, 1: { color: '#e31a1c' }, 2: { color: '#33a02c' } }
      });
    ts.style().set({ height: '260px', stretch: 'horizontal' });
    resultsPanel.add(ts);
  }

  // --- 8.5 histogram ----------------------------------------------------------
  updateHistogram();
}

var histHolder = ui.Panel();
resultsPanel.add(histHolder);

function updateHistogram() {
  if (!state || !state.p.showHist) { return; }
  var sel = indexSelect.getValue();
  // histHolder is cleared by resultsPanel.clear() inside analyse(); re-add if needed
  if (resultsPanel.widgets().indexOf(histHolder) === -1) { resultsPanel.add(histHolder); }
  histHolder.clear();
  var vis = INDEX_META[sel].vis;
  var h = ui.Chart.image.histogram({
    image: state.comp.select(sel), region: aoi,
    scale: Math.max(state.p.statScale, 60), maxPixels: 1e9,
    minBucketWidth: (vis.max - vis.min) / 100
  }).setOptions({
    title: sel + ' histogram', legend: { position: 'none' },
    hAxis: { title: sel, viewWindow: { min: vis.min, max: vis.max } },
    vAxis: { title: 'Pixel count' }, colors: [vis.palette[vis.palette.length - 1]]
  });
  h.style().set({ height: '220px', stretch: 'horizontal' });
  histHolder.add(h);
}

// =============================================================================
// 9. CLICK INSPECTOR
// =============================================================================
map.onClick(function (c) {
  if (!state) { return; }
  inspectorLabel.setValue('Reading pixel ...');
  var pt = ee.Geometry.Point([c.lon, c.lat]);
  state.comp.select(INDEX_NAMES).addBands(state.classes).reduceRegion({
    reducer: ee.Reducer.first(), geometry: pt, scale: 30
  }).evaluate(function (v, err) {
    if (err || !v || v.NDWI === null || v.NDWI === undefined) {
      inspectorLabel.setValue('No valid data at (' + fmt(c.lon, 4) + ', ' + fmt(c.lat, 4) + ').');
      return;
    }
    inspectorLabel.setValue(
        'Lon/Lat: ' + fmt(c.lon, 4) + ', ' + fmt(c.lat, 4) + '\n' +
        'Class: ' + CLASS_NAMES[v.CLASS - 1] + '\n' +
        'NDWI ' + fmt(v.NDWI, 3) + '   MNDWI ' + fmt(v.MNDWI, 3) + '\n' +
        'NDBI ' + fmt(v.NDBI, 3) + '   NDVI ' + fmt(v.NDVI, 3) + '\n' +
        'BUI ' + fmt(v.BUI, 3) + '   LST ' + fmt(v.LST, 1) + ' deg C');
    inspectorLabel.style().set({ whiteSpace: 'pre', fontSize: '12px', color: '#222' });
  });
});

// =============================================================================
// 10. EXPORTS
// =============================================================================
function exportIndices() {
  if (!state) { setStatus('Run the analysis first.', true); return; }
  Export.image.toDrive({
    image: state.comp.select(INDEX_NAMES).toFloat(),
    description: 'Indices_' + state.p.start + '_' + state.p.end,
    folder: 'GEE_Exports',
    region: aoi,
    scale: CONFIG.exportScale,
    maxPixels: 1e13
  });
  setStatus('Export task created -> open the Tasks tab and click RUN.');
}

function exportClasses() {
  if (!state) { setStatus('Run the analysis first.', true); return; }
  Export.image.toDrive({
    image: state.classes,
    description: 'LandCover_' + state.p.start + '_' + state.p.end,
    folder: 'GEE_Exports',
    region: aoi,
    scale: CONFIG.exportScale,
    maxPixels: 1e13
  });
  setStatus('Export task created -> open the Tasks tab and click RUN.');
}

// =============================================================================
// 11. START
// =============================================================================
map.centerObject(aoi);
run();
