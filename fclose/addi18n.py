import json, sys, collections
root = '/home/claude/f-close/src/i18n/'
P1 = "{n} file has unsaved changes. Save before closing?|{n} files have unsaved changes. Save before closing?"
P2 = "Rotated {n} page.|Rotated {n} pages."
new = {
 "{name} has unsaved changes. Save before closing?": dict(fr="{name} a des modifications non enregistrées. Les enregistrer avant de fermer ?", es="{name} tiene cambios sin guardar. ¿Guardarlos antes de cerrar?", ar="في {name} تغييرات غير محفوظة. هل تريد حفظها قبل الإغلاق؟", bn="{name}-এ অসংরক্ষিত পরিবর্তন আছে। বন্ধ করার আগে সংরক্ষণ করবেন?", zh="{name} 有未保存的更改。关闭前保存吗？"),
 P1: dict(
  fr={"one":"{n} fichier contient des modifications non enregistrées. Enregistrer avant de fermer ?","many":"{n} fichiers contiennent des modifications non enregistrées. Enregistrer avant de fermer ?","other":"{n} fichiers contiennent des modifications non enregistrées. Enregistrer avant de fermer ?"},
  es={"one":"{n} archivo tiene cambios sin guardar. ¿Guardar antes de cerrar?","many":"{n} de archivos tienen cambios sin guardar. ¿Guardar antes de cerrar?","other":"{n} archivos tienen cambios sin guardar. ¿Guardar antes de cerrar?"},
  ar={"zero":"لا توجد ملفات بها تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟","one":"يحتوي ملف واحد على تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟","two":"يحتوي ملفان على تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟","few":"تحتوي {n} ملفات على تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟","many":"يحتوي {n} ملفًا على تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟","other":"يحتوي {n} ملف على تغييرات غير محفوظة. هل تريد الحفظ قبل الإغلاق؟"},
  bn={"one":"{n}টি ফাইলে সংরক্ষণ না করা পরিবর্তন আছে। বন্ধ করার আগে সংরক্ষণ করবেন?","other":"{n}টি ফাইলে সংরক্ষণ না করা পরিবর্তন আছে। বন্ধ করার আগে সংরক্ষণ করবেন?"},
  zh={"other":"{n} 个文件有未保存的更改。关闭前保存吗？"}),
 "Don't save": dict(fr="Ne pas enregistrer", es="No guardar", ar="عدم الحفظ", bn="সংরক্ষণ করবেন না", zh="不保存"),
 P2: dict(
  fr={"one":"{n} page pivotée.","many":"{n} pages pivotées.","other":"{n} pages pivotées."},
  es={"one":"{n} página girada.","many":"{n} de páginas giradas.","other":"{n} páginas giradas."},
  ar={"zero":"لم يتم تدوير أي صفحة.","one":"تم تدوير صفحة واحدة.","two":"تم تدوير صفحتين.","few":"تم تدوير {n} صفحات.","many":"تم تدوير {n} صفحة.","other":"تم تدوير {n} صفحة."},
  bn={"one":"{n}টি পৃষ্ঠা ঘোরানো হয়েছে।","other":"{n}টি পৃষ্ঠা ঘোরানো হয়েছে।"},
  zh={"other":"已旋转 {n} 页。"}),
 "Find in all open files": dict(fr="Rechercher dans tous les fichiers ouverts", es="Buscar en todos los archivos abiertos", ar="البحث في كل الملفات المفتوحة", bn="সব খোলা ফাইলে খুঁজুন", zh="在所有打开的文件中查找"),
 "All open files": dict(fr="Tous les fichiers ouverts", es="Todos los archivos abiertos", ar="كل الملفات المفتوحة", bn="সব খোলা ফাইল", zh="所有打开的文件"),
}
remove = ["{name} has unsaved changes. Close it anyway?"]
for l in ['fr','es','ar','bn','zh']:
    d = json.load(open(root+l+'.json'), object_pairs_hook=collections.OrderedDict)
    for k in remove: d.pop(k, None)
    for k, tr in new.items():
        if k in d: print(l, 'exists', k); continue
        items = list(d.items()); pos = next((i for i,(kk,_) in enumerate(items) if kk > k), len(items))
        items.insert(pos, (k, tr[l])); d = collections.OrderedDict(items)
    open(root+l+'.json','w').write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
