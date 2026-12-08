"""Read a bounded, plain .xlsx worksheet for the local integration import."""
import argparse
import csv
import io
import posixpath
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PKG = "{http://schemas.openxmlformats.org/package/2006/relationships}"
MAX_ZIP = 2_000_000
MAX_XML = 6_000_000
MAX_ROWS = 501
MAX_COLUMNS = 48

def xml(archive, name):
    item = archive.getinfo(name)
    if item.file_size > MAX_XML:
        raise ValueError("工作表内容超出上限。")
    data = archive.read(item)
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("工作簿包含不支持的 XML 声明。")
    return ET.fromstring(data)

def cell_text(elem):
    return ''.join(node.text or '' for node in elem.iter(MAIN + 't'))

def sheet_csv(data, sheet_name=None):
    if len(data) > MAX_ZIP:
        raise ValueError("测试版限 2 MB 的 .xlsx 文件。")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = set(archive.namelist())
        if len(names) != len(archive.infolist()) or len(names) > 2000:
            raise ValueError("工作簿内部项不受支持。")
        if any(x.lower().endswith("vbaproject.bin") for x in names):
            raise ValueError("请另存为无宏 .xlsx。")
        book = xml(archive, "xl/workbook.xml")
        rels = xml(archive, "xl/_rels/workbook.xml.rels")
        available = book.findall(f"{MAIN}sheets/{MAIN}sheet")
        if not available:
            raise ValueError("工作簿没有工作表。")
        if sheet_name:
            chosen = next((s for s in available if s.get("name") == sheet_name), None)
            if chosen is None:
                raise ValueError("找不到这个工作表名称。")
        elif len(available) == 1:
            chosen = available[0]
        else:
            raise ValueError("工作簿有多个工作表，请填工作表名称。")
        relationship_id = chosen.get(REL + "id")
        relation = next((r for r in rels.findall(PKG + "Relationship")
                         if r.get("Id") == relationship_id), None)
        if (relation is None or relation.get("TargetMode") == "External" or
                not relation.get("Type", "").endswith("/worksheet")):
            raise ValueError("工作表引用不受支持。")
        target = relation.get("Target", "")
        file_name = posixpath.normpath(target.lstrip("/") if target.startswith("/")
                                      else posixpath.join("xl", target))
        if not file_name.startswith("xl/worksheets/") or not file_name.endswith(".xml"):
            raise ValueError("工作表路径不受支持。")
        strings = []
        if "xl/sharedStrings.xml" in names:
            strings = [cell_text(item) for item in
                       xml(archive,"xl/sharedStrings.xml").findall(MAIN+"si")]
        sheet = xml(archive, file_name)
        rows = []
        for row in sheet.findall(f"{MAIN}sheetData/{MAIN}row"):
            out = {}
            for c in row.findall(MAIN+"c"):
                if c.find(MAIN+"f") is not None:
                    raise ValueError("含公式，请先复制为值再导入。")
                coordinate = re.fullmatch(r"([A-Z]{1,3})([1-9]\d*)", c.get("r", ""))
                if coordinate is None:
                    raise ValueError("工作表存在不支持的单元格地址。")
                index=0
                for letter in coordinate[1]:
                    index=index*26+ord(letter)-ord('A')+1
                raw_value=c.findtext(MAIN+"v","")
                value_type=c.get("t","n")
                if value_type=="s":
                    n=int(raw_value)
                    if not 0<=n<len(strings):
                        raise ValueError("工作簿文本索引无效。")
                    content=strings[n]
                elif value_type=="inlineStr":
                    content=cell_text(c)
                elif value_type in ("n","str"):
                    content=raw_value
                else:
                    raise ValueError("请将日期、编号和状态另存为规范文本。")
                if content:
                    if index>MAX_COLUMNS:
                        raise ValueError("工作表列数超出限制。")
                    if index in out:
                        raise ValueError("工作表同一行存在重复单元格。")
                    out[index]=(content,value_type)
            if out:
                rows.append(out)
                if len(rows)>MAX_ROWS:
                    raise ValueError("最多 500 条数据，加一行表头。")
        if not rows:
            raise ValueError("工作表没有数据。")
        fields=rows[0]
        width=max(fields)
        keys={i:fields.get(i,("",''))[0].strip() for i in range(1,width+1)}
        required_text=re.compile(r"(^externalId$|Code$|Ref$|日期|编号|号$|号（可空）$|索引|原记录号)")
        output=io.StringIO()
        writer=csv.writer(output)
        for rno,row in enumerate(rows):
            if max(row)>width:
                raise ValueError("数据列超出表头。")
            if rno:
                for index,(content,type_name) in row.items():
                    if type_name=="n" and required_text.search(keys[index]):
                        raise ValueError("编号或日期请保留为文本，避免丢失前导零或转换日期。")
            writer.writerow([row.get(i,("", ""))[0] for i in range(1,width+1)])
        return output.getvalue()

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--sheet")
    args=p.parse_args()
    try:
        result=sheet_csv(sys.stdin.buffer.read(MAX_ZIP+1),args.sheet)
        sys.stdout.buffer.write(result.encode("utf-8"))
    except (ValueError,zipfile.BadZipFile,KeyError,ET.ParseError) as error:
        sys.stderr.buffer.write(str(error).encode("utf-8"))
        sys.exit(2)

if __name__=="__main__":
    main()
