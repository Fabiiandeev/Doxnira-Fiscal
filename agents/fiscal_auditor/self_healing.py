"""Motor determinístico + NVIDIA de blindagem DF-e, autocorreção cStat e auditoria SPED."""

from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import date
from typing import Any

from .nvidia_client import call_nvidia_auditor

UF_IBGE_PREFIX = {
    "RO": "11", "AC": "12", "AM": "13", "RR": "14", "PA": "15", "AP": "16", "TO": "17",
    "MA": "21", "PI": "22", "CE": "23", "RN": "24", "PB": "25", "PE": "26", "AL": "27",
    "SE": "28", "BA": "29", "MG": "31", "ES": "32", "RJ": "33", "SP": "35", "PR": "41",
    "SC": "42", "RS": "43", "MS": "50", "MT": "51", "GO": "52", "DF": "53",
}
AUTHORIZED_CSTATS = {"100", "101", "135", "104"}
CONTINGENCY_CSTATS = {"108", "109"}
BLOCK_ORDER = ["0", "B", "C", "D", "E", "F", "G", "H", "K", "1", "9"]
IDE_ORDER = ["cUF", "cNF", "natOp", "mod", "serie", "nNF", "dhEmi", "tpNF", "idDest", "cMunFG", "tpImp", "tpEmis", "cDV", "tpAmb", "finNFe", "indFinal", "indPres", "procEmi", "verProc"]
INF_MDFE_ORDER = ["ide", "emit", "infModal", "infDoc", "seg", "prodPred", "tot", "lacres", "autXML", "infAdic", "infRespTec"]
INF_CTE_ORDER = ["ide", "compl", "emit", "rem", "exped", "receb", "dest", "vPrest", "imp", "infCTeNorm", "infCteComp", "autXML", "infRespTec", "infSolicNFF"]


def _local_name(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def _digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def _clean_text(value: str | None) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", value.replace("\r", " ").replace("\n", " ").replace("\t", " ")).strip()


def _mod11_dv(key43: str) -> str:
    weights = [2, 3, 4, 5, 6, 7, 8, 9]
    total = sum(int(d) * weights[i % 8] for i, d in enumerate(reversed(key43)))
    rem = total % 11
    return "0" if rem in (0, 1) else str(11 - rem)


def _valid_gtin(gtin: str) -> bool:
    if gtin == "SEM GTIN":
        return True
    if not gtin.isdigit() or len(gtin) not in (8, 12, 13, 14):
        return False
    body, check = gtin[:-1], int(gtin[-1])
    total = sum(int(d) * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body)))
    return ((10 - (total % 10)) % 10) == check


def _base_response(
    modo: str,
    referencia: str,
    escopo: list[str],
    falhas: list[dict[str, str]],
    alteracoes: list[dict[str, str]],
    status: str = "CORRIGIDO_AUTOMATICAMENTE",
    tentativa: int = 1,
    checklist: list[str] | None = None,
) -> dict[str, Any]:
    today = date.today().isoformat()
    return {
        "modo_operacao": modo,
        "identificacao_normativa": {
            "referencia": referencia,
            "escopo": escopo,
            "data_homologacao": today,
            "data_producao": today,
        },
        "auditoria_tecnica": {"falhas_ou_mudancas_detectadas": falhas},
        "autocorrecao_executada": {
            "status": status,
            "tentativa_numero": tentativa,
            "alteracoes_dados": alteracoes,
        },
        "impacto_prisma_schema": {"requer_migracao": False, "alteracoes": []},
        "patches_codigo": [],
        "checklist_validacao_final": checklist or [],
    }


def _find_child(parent: ET.Element | None, name: str) -> ET.Element | None:
    if parent is None:
        return None
    for child in parent:
        if _local_name(child.tag) == name:
            return child
    return None


def _find_all(parent: ET.Element | None, name: str) -> list[ET.Element]:
    if parent is None:
        return []
    return [el for el in parent.iter() if _local_name(el.tag) == name]


def prevalidate_xml(xml_str: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    """Executa as 4 barreiras de blindagem pré-transmissão antes de assinar o XML."""
    context = context or {}
    falhas: list[dict[str, str]] = []
    alteracoes: list[dict[str, str]] = []
    model = str(context.get("model") or "55")
    escopo = ["NFCE_65"] if model == "65" else ["CTE_57"] if model in ("57", "67") else ["MDFE_58"] if model == "58" else ["NFE_55"]

    try:
        root = ET.fromstring(xml_str.strip())
    except ET.ParseError as exc:
        falhas.append({
            "codigo": "XML_PARSE_ERROR",
            "localizacao": "root",
            "causa_raiz": str(exc),
            "regra_validacao": "Barreira 1 — XML bem formado conforme XSD",
        })
        res = _base_response(
            "CORRECAO_TRANSMISSAO_DFE",
            "Blindagem Pré-Transmissão (4 Barreiras)",
            escopo,
            falhas,
            alteracoes,
            status="REQUER_INTERVENCAO_MANUAL",
            checklist=["Corrigir sintaxe XML antes da assinatura"],
        )
        res["xml_corrigido"] = xml_str
        return res

    # Barreira 1: Sanitização e remoção de tags opcionais vazias
    for parent in root.iter():
        for child in list(parent):
            if len(child) == 0 and (child.text is None or child.text.strip() == "") and not child.attrib:
                name = _local_name(child.tag)
                parent.remove(child)
                alteracoes.append({"alvo": name, "antes": "<vazio>", "depois": "<removida>", "regra_aplicada": "Barreira 1 — Suprimir tag vazia"})

    for el in root.iter():
        name = _local_name(el.tag)
        if el.text and len(el) == 0:
            cleaned = _clean_text(el.text)
            if cleaned != el.text:
                alteracoes.append({"alvo": name, "antes": repr(el.text), "depois": cleaned, "regra_aplicada": "Barreira 1 — Sanitização whitespace/quebras"})
                el.text = cleaned
            if name in {"CNPJ", "CPF", "CEP", "cMun", "cMunFG", "NCM", "CEST"}:
                only_digits = _digits(el.text)
                if only_digits != el.text:
                    alteracoes.append({"alvo": name, "antes": el.text, "depois": only_digits, "regra_aplicada": "Barreira 1 — Remover máscara numérica"})
                    el.text = only_digits
            elif name == "IE":
                upper = el.text.upper()
                norm_ie = "ISENTO" if upper == "ISENTO" else _digits(el.text)
                if norm_ie and norm_ie != el.text:
                    alteracoes.append({"alvo": "IE", "antes": el.text, "depois": norm_ie, "regra_aplicada": "Barreira 3 — IE limpa sem máscara"})
                    el.text = norm_ie

    inf_nfe = next((el for el in root.iter() if _local_name(el.tag) == "infNFe"), None)
    inf_mdfe = next((el for el in root.iter() if _local_name(el.tag) == "infMDFe"), None)
    inf_cte = next((el for el in root.iter() if _local_name(el.tag) == "infCte"), None)
    if inf_cte is not None:
        escopo = ["CTE_57"]
        present_cte = [_local_name(c.tag) for c in inf_cte if _local_name(c.tag) in INF_CTE_ORDER]
        expected_cte = [t for t in INF_CTE_ORDER if t in present_cte]
        if present_cte != expected_cte:
            falhas.append({
                "codigo": "XSD_TAG_ORDER_INFCTE",
                "localizacao": "infCte",
                "causa_raiz": f"Ordem atual {present_cte} diverge do XSD 4.00 ({expected_cte})",
                "regra_validacao": "Barreira 1 — Ordem XSD <infCte versao='4.00'>",
            })
        cte_id = inf_cte.attrib.get("Id", "")
        if cte_id.startswith("CTe"):
            ckey = cte_id[3:]
            if len(ckey) == 44 and ckey.isdigit():
                expected_cte_dv = _mod11_dv(ckey[:43])
                if ckey[43] != expected_cte_dv:
                    falhas.append({
                        "codigo": "CTE_CHAVE_DV_INVALIDO",
                        "localizacao": "infCte/@Id",
                        "causa_raiz": f"DV {ckey[43]} != esperado {expected_cte_dv}",
                        "regra_validacao": "Barreira 3 — Módulo 11 da Chave CT-e (Mod. 57/67)",
                    })
                    fixed_ckey = ckey[:43] + expected_cte_dv
                    inf_cte.attrib["Id"] = f"CTe{fixed_ckey}"
                    alteracoes.append({"alvo": "infCte/@Id", "antes": ckey, "depois": fixed_ckey, "regra_aplicada": "Barreira 3 — Correção DV Módulo 11 CT-e"})
    if inf_mdfe is not None:
        escopo = ["MDFE_58"]
        present_mdfe = [_local_name(c.tag) for c in inf_mdfe if _local_name(c.tag) in INF_MDFE_ORDER]
        expected_mdfe = [t for t in INF_MDFE_ORDER if t in present_mdfe]
        if present_mdfe != expected_mdfe:
            falhas.append({
                "codigo": "XSD_TAG_ORDER_INFMDFE",
                "localizacao": "infMDFe",
                "causa_raiz": f"Ordem atual {present_mdfe} diverge do XSD 3.00a+ ({expected_mdfe})",
                "regra_validacao": "Barreira 1 — Ordem XSD <infMDFe versao='3.00'>",
            })
        mdfe_id = inf_mdfe.attrib.get("Id", "")
        if mdfe_id.startswith("MDFe"):
            mkey = mdfe_id[4:]
            if len(mkey) == 44 and mkey.isdigit():
                expected_mdfe_dv = _mod11_dv(mkey[:43])
                if mkey[43] != expected_mdfe_dv:
                    falhas.append({
                        "codigo": "MDFE_CHAVE_DV_INVALIDO",
                        "localizacao": "infMDFe/@Id",
                        "causa_raiz": f"DV {mkey[43]} != esperado {expected_mdfe_dv}",
                        "regra_validacao": "Barreira 3 — Módulo 11 da Chave MDF-e (Mod. 58)",
                    })
                    fixed_mkey = mkey[:43] + expected_mdfe_dv
                    inf_mdfe.attrib["Id"] = f"MDFe{fixed_mkey}"
                    alteracoes.append({"alvo": "infMDFe/@Id", "antes": mkey, "depois": fixed_mkey, "regra_aplicada": "Barreira 3 — Correção DV Módulo 11 MDF-e"})

    ide = _find_child(inf_nfe, "ide")
    if ide is not None:
        present = [_local_name(c.tag) for c in ide if _local_name(c.tag) in IDE_ORDER]
        expected = [t for t in IDE_ORDER if t in present]
        if present != expected:
            falhas.append({
                "codigo": "XSD_TAG_ORDER_IDE",
                "localizacao": "infNFe/ide",
                "causa_raiz": f"Ordem atual {present} diverge do XSD",
                "regra_validacao": "Barreira 1 — Ordem XSD <ide>",
            })

    # Barreira 2: Integridade matemática ao centavo
    dets = _find_all(inf_nfe, "det")
    sum_prod = round(sum(float(_find_child(_find_child(d, "prod"), "vProd").text or 0) for d in dets if _find_child(_find_child(d, "prod"), "vProd") is not None), 2)
    icms_tot = _find_child(_find_child(inf_nfe, "total"), "ICMSTot")
    if icms_tot is not None:
        vprod_el = _find_child(icms_tot, "vProd")
        vnf_el = _find_child(icms_tot, "vNF")
        if vprod_el is not None and dets:
            declared_prod = round(float(vprod_el.text or 0), 2)
            diff = round(sum_prod - declared_prod, 2)
            if abs(diff) > 0:
                falhas.append({
                    "codigo": "MATH_VPROD_MISMATCH",
                    "localizacao": "total/ICMSTot/vProd",
                    "causa_raiz": f"Soma dos itens ({sum_prod:.2f}) != vProd ({declared_prod:.2f})",
                    "regra_validacao": "Barreira 2 — Conferência ao centavo",
                })
                if abs(diff) <= 0.05:
                    vprod_el.text = f"{sum_prod:.2f}"
                    alteracoes.append({"alvo": "ICMSTot/vProd", "antes": f"{declared_prod:.2f}", "depois": f"{sum_prod:.2f}", "regra_aplicada": "Barreira 2 — Ajuste de arredondamento"})
        if vnf_el is not None:
            def _num(tag: str) -> float:
                el = _find_child(icms_tot, tag)
                return float(el.text or 0) if el is not None and el.text else 0.0
            calc_vnf = round(_num("vProd") - _num("vDesc") + _num("vST") + _num("vFrete") + _num("vSeg") + _num("vOutro") + _num("vII") + _num("vIPI") + _num("vIPIDevol"), 2)
            decl_vnf = round(float(vnf_el.text or 0), 2)
            if abs(calc_vnf - decl_vnf) > 0.01:
                falhas.append({
                    "codigo": "MATH_VNF_MISMATCH",
                    "localizacao": "total/ICMSTot/vNF",
                    "causa_raiz": f"vNF calculado ({calc_vnf:.2f}) != declarado ({decl_vnf:.2f})",
                    "regra_validacao": "Barreira 2 — Tolerância máxima R$ 0,01",
                })
                vnf_el.text = f"{calc_vnf:.2f}"
                alteracoes.append({"alvo": "ICMSTot/vNF", "antes": f"{decl_vnf:.2f}", "depois": f"{calc_vnf:.2f}", "regra_aplicada": "Barreira 2 — Recálculo vNF"})

    pag = _find_child(inf_nfe, "pag")
    if pag is not None and icms_tot is not None and _find_child(icms_tot, "vNF") is not None:
        vnf_val = float(_find_child(icms_tot, "vNF").text or 0)
        det_pags = _find_all(pag, "detPag")
        sum_pag = round(sum(float(_find_child(dp, "vPag").text or 0) for dp in det_pags if _find_child(dp, "vPag") is not None), 2)
        vtroco_el = _find_child(pag, "vTroco")
        if sum_pag > vnf_val:
            expected_troco = round(sum_pag - vnf_val, 2)
            if vtroco_el is None:
                vtroco_el = ET.SubElement(pag, "vTroco")
                vtroco_el.text = f"{expected_troco:.2f}"
                alteracoes.append({"alvo": "pag/vTroco", "antes": "<ausente>", "depois": f"{expected_troco:.2f}", "regra_aplicada": "Barreira 2 — vTroco = soma(vPag) - vNF"})
            elif abs(float(vtroco_el.text or 0) - expected_troco) > 0.01:
                antes = vtroco_el.text or "0.00"
                vtroco_el.text = f"{expected_troco:.2f}"
                alteracoes.append({"alvo": "pag/vTroco", "antes": antes, "depois": f"{expected_troco:.2f}", "regra_aplicada": "Barreira 2 — Ajuste vTroco"})

    # Barreira 3: Chave de Acesso (Módulo 11) e GTIN (Módulo 10)
    if inf_nfe is not None and inf_nfe.attrib.get("Id", "").startswith("NFe"):
        key = inf_nfe.attrib["Id"][3:]
        if len(key) == 44 and key.isdigit():
            expected_dv = _mod11_dv(key[:43])
            if key[43] != expected_dv:
                falhas.append({
                    "codigo": "CHAVE_DV_INVALIDO",
                    "localizacao": "infNFe/@Id",
                    "causa_raiz": f"DV {key[43]} != esperado {expected_dv}",
                    "regra_validacao": "Barreira 3 — Módulo 11 da Chave de Acesso",
                })
                fixed_key = key[:43] + expected_dv
                inf_nfe.attrib["Id"] = f"NFe{fixed_key}"
                alteracoes.append({"alvo": "infNFe/@Id", "antes": key, "depois": fixed_key, "regra_aplicada": "Barreira 3 — Correção DV Módulo 11"})

    for gtin_tag in ("cEAN", "cEANTrib"):
        for gtin_el in _find_all(inf_nfe, gtin_tag):
            val = (gtin_el.text or "").strip()
            if val and not _valid_gtin(val):
                falhas.append({
                    "codigo": "GTIN_DV_INVALIDO",
                    "localizacao": gtin_tag,
                    "causa_raiz": f"GTIN '{val}' inválido no Módulo 10",
                    "regra_validacao": "Barreira 3 — GTIN válido ou 'SEM GTIN'",
                })
                gtin_el.text = "SEM GTIN"
                alteracoes.append({"alvo": gtin_tag, "antes": val, "depois": "SEM GTIN", "regra_aplicada": "Barreira 3 — Substituição por SEM GTIN"})

    # Barreira 4: Regras específicas NF-e/NFC-e (idDest vs CFOP, indIEDest vs IE, UF vs cMun)
    emit = _find_child(inf_nfe, "emit")
    dest = _find_child(inf_nfe, "dest")
    if emit is not None:
        uf_emit = (_find_child(_find_child(emit, "enderEmit"), "UF").text or "").strip() if _find_child(_find_child(emit, "enderEmit"), "UF") is not None else ""
        cmun_emit = (_find_child(_find_child(emit, "enderEmit"), "cMun").text or "").strip() if _find_child(_find_child(emit, "enderEmit"), "cMun") is not None else ""
        if uf_emit in UF_IBGE_PREFIX and len(cmun_emit) == 7 and not cmun_emit.startswith(UF_IBGE_PREFIX[uf_emit]):
            falhas.append({
                "codigo": "IBGE_UF_MISMATCH",
                "localizacao": "emit/enderEmit/cMun",
                "causa_raiz": f"cMun {cmun_emit} não pertence à UF {uf_emit}",
                "regra_validacao": "Barreira 3 — Coerência IBGE x UF",
            })

    if dest is not None:
        ind_ie = _find_child(dest, "indIEDest")
        ie_dest = _find_child(dest, "IE")
        if ind_ie is not None and ind_ie.text == "9" and ie_dest is not None:
            dest.remove(ie_dest)
            alteracoes.append({"alvo": "dest/IE", "antes": ie_dest.text or "", "depois": "<removida>", "regra_aplicada": "Barreira 4 — indIEDest=9 não informa IE"})

    xml_out = ET.tostring(root, encoding="unicode")
    status = "CORRIGIDO_AUTOMATICAMENTE" if not falhas or len(alteracoes) >= len(falhas) else "REQUER_INTERVENCAO_MANUAL"
    res = _base_response(
        "CORRECAO_TRANSMISSAO_DFE",
        "Blindagem Pré-Transmissão (4 Barreiras)",
        escopo,
        falhas,
        alteracoes,
        status=status,
        checklist=[
            f"Barreiras 1-4 executadas ({len(falhas)} falha(s), {len(alteracoes)} correção(ões))",
            "XML pronto para assinatura digital" if status == "CORRIGIDO_AUTOMATICAMENTE" else "Revisão manual pendente",
        ],
    )
    res["xml_corrigido"] = xml_out
    return res


def heal_sefaz_rejection(
    payload: dict[str, Any],
    cstat: str,
    xmotivo: str = "",
    attempt: int = 1,
    max_attempts: int = 3,
) -> dict[str, Any]:
    """Motor de autocorreção em tempo real (Self-Healing) para rejeições SEFAZ."""
    cstat = str(cstat or "").strip()
    model = str(payload.get("model") or "55")
    escopo = ["NFCE_65"] if model == "65" else ["MDFE_58"] if model == "58" else ["CTE_57"] if model in ("57", "67") else ["NFE_55"]
    falhas = [{
        "codigo": f"cStat {cstat}",
        "localizacao": "SEFAZ_RETORNO",
        "causa_raiz": xmotivo or f"Retorno SEFAZ cStat {cstat}",
        "regra_validacao": "Autocorreção Self-Healing DF-e",
    }]
    alteracoes: list[dict[str, str]] = []
    healed_payload = dict(payload)

    if cstat in AUTHORIZED_CSTATS:
        res = _base_response("CORRECAO_TRANSMISSAO_DFE", f"cStat {cstat}", escopo, [], [], status="CORRIGIDO_AUTOMATICAMENTE", tentativa=attempt, checklist=["Documento já autorizado/processado pela SEFAZ"])
        res["payload_corrigido"] = healed_payload
        return res

    if cstat in CONTINGENCY_CSTATS:
        if model in ("57", "67"):
            uf = str(payload.get("uf") or payload.get("UF") or "").upper()
            svc_code = "8" if uf in {"SP", "AP", "PE", "RR"} else "7"
            svc_name = "SVC-SP" if svc_code == "8" else "SVC-RS"
            contingencia = f"tpEmis={svc_code} (CT-e {svc_name})"
            healed_payload["tpEmis"] = svc_code
        elif model == "58":
            contingencia = "tpEmis=2 (MDF-e Contingência Offline)"
            healed_payload["tpEmis"] = "2"
        elif model == "65":
            contingencia = "tpEmis=9 (NFC-e Offline)"
            healed_payload["tpEmis"] = "9"
        else:
            contingencia = "SVC-AN / SVC-RS (Contingência NF-e)"
            healed_payload["tpEmis"] = "6"
        healed_payload["contingencia"] = contingencia
        alteracoes.append({"alvo": "ide/tpEmis", "antes": str(payload.get("tpEmis", "1")), "depois": healed_payload["tpEmis"], "regra_aplicada": f"Contingência automática para cStat {cstat}: {contingencia}"})
        res = _base_response("CORRECAO_TRANSMISSAO_DFE", f"cStat {cstat}", escopo, falhas, alteracoes, status="CONTINGENCIA_ACIONADA", tentativa=attempt, checklist=[f"Acionar {contingencia} e retransmitir"])
        res["payload_corrigido"] = healed_payload
        return res

    if cstat == "204":
        old_nnf = int(_digits(str(payload.get("nNF", payload.get("numero", "0")))) or "0")
        new_nnf = old_nnf + 1
        healed_payload["nNF"] = new_nnf
        healed_payload["numero"] = new_nnf
        alteracoes.append({"alvo": "ide/nNF", "antes": str(old_nnf), "depois": str(new_nnf), "regra_aplicada": "Incremento de nNF contra duplicidade (cStat 204)"})
    elif cstat in {"209", "232"}:
        healed_payload["indIEDest"] = "9"
        healed_payload.pop("ie", None)
        alteracoes.append({"alvo": "dest/indIEDest", "antes": str(payload.get("indIEDest", "")), "depois": "9", "regra_aplicada": f"Ajuste cadastral IE/indIEDest para cStat {cstat}"})
    elif cstat in {"215", "225"} and isinstance(payload.get("xml"), str):
        pre = prevalidate_xml(payload["xml"], payload)
        healed_payload["xml"] = pre["xml_corrigido"]
        alteracoes.extend(pre["autocorrecao_executada"]["alteracoes_dados"])
    elif cstat == "539":
        if model == "58":
            old_cmdf = str(payload.get("cMDF", "00000001"))
            new_cmdf = str((int(_digits(old_cmdf) or "1") + attempt * 17) % 99999999).zfill(8)
            healed_payload["cMDF"] = new_cmdf
            alteracoes.append({"alvo": "ide/cMDF", "antes": old_cmdf, "depois": new_cmdf, "regra_aplicada": "Regeneração de cMDF contra duplicidade MDF-e (cStat 539)"})
        else:
            old_cnf = str(payload.get("cNF", "00000001"))
            new_cnf = str((int(_digits(old_cnf) or "1") + attempt * 17) % 99999999).zfill(8)
            healed_payload["cNF"] = new_cnf
            alteracoes.append({"alvo": "ide/cNF", "antes": old_cnf, "depois": new_cnf, "regra_aplicada": "Regeneração de cNF contra duplicidade (cStat 539)"})
    elif cstat in {"610", "866"} and isinstance(payload.get("xml"), str):
        pre = prevalidate_xml(payload["xml"], payload)
        healed_payload["xml"] = pre["xml_corrigido"]
        alteracoes.extend(pre["autocorrecao_executada"]["alteracoes_dados"])
    elif cstat in {"611", "883"}:
        healed_payload["cEAN"] = "SEM GTIN"
        healed_payload["cEANTrib"] = "SEM GTIN"
        alteracoes.append({"alvo": "prod/cEAN", "antes": str(payload.get("cEAN", "")), "depois": "SEM GTIN", "regra_aplicada": f"Fallback GTIN para cStat {cstat}"})
    elif cstat in {"412", "413", "580"} and model in ("57", "67"):
        healed_payload["recalcular_vTPrest_componentes"] = True
        alteracoes.append({"alvo": "vPrest/vTPrest", "antes": str(payload.get("vTPrest", "")), "depois": "recalculado_soma_Comp", "regra_aplicada": f"cStat {cstat} — Recalcular vTPrest pela soma de Comp[].vComp"})
    elif cstat == "517" and model in ("57", "67"):
        clean_rntrc = _digits(str(payload.get("rntrc") or payload.get("RNTRC") or ""))
        fixed_rntrc = clean_rntrc.zfill(8)[:8] if clean_rntrc else "00000000"
        healed_payload["rntrc"] = fixed_rntrc
        alteracoes.append({"alvo": "infModal/rodo/RNTRC", "antes": str(payload.get("rntrc", "")), "depois": fixed_rntrc, "regra_aplicada": "cStat 517 — Normalizar RNTRC rodoviário para 8 dígitos"})
    elif cstat in {"678", "691"} and model in ("57", "67"):
        raw_keys = payload.get("referencedNfeKeys")
        if isinstance(raw_keys, list):
            seen_cte_keys: set[str] = set()
            valid_keys: list[str] = []
            for k in raw_keys:
                kd = _digits(str(k))
                if len(kd) == 44 and _mod11_dv(kd[:43]) == kd[43] and kd not in seen_cte_keys:
                    seen_cte_keys.add(kd)
                    valid_keys.append(kd)
            healed_payload["referencedNfeKeys"] = valid_keys
        alteracoes.append({"alvo": "infDoc/infNFe", "antes": "chaves_invalidas_ou_duplicadas", "depois": "chaves_sanitizadas", "regra_aplicada": f"cStat {cstat} — Remover chaves infNFe inválidas/duplicadas"})
    elif cstat == "612" and model == "58":
        healed_payload["revalidar_ibge_uf"] = True
        alteracoes.append({"alvo": "ide/cMun", "antes": str(payload.get("loadingCityCode", "")), "depois": "alinhar_prefixo_ibge_uf", "regra_aplicada": "cStat 612 — Coerência código IBGE 7 dígitos x UF"})
    elif cstat == "662" and model == "58":
        healed_payload["exigir_infPercurso"] = True
        alteracoes.append({"alvo": "ide/infPercurso", "antes": "vazio", "depois": "preencher_ufs_intermediarias", "regra_aplicada": "cStat 662 — UFs não limítrofes exigem infPercurso"})
    elif cstat == "663":
        healed_payload["acao_previa"] = "ENCERRAR_MDFE_ANTERIOR_ABERTO"
        alteracoes.append({"alvo": "mdfe/encerramento", "antes": "aberto", "depois": "encerrar_antes_de_retransmitir", "regra_aplicada": "cStat 663 — Encerrar MDF-e anterior na UF"})
    elif cstat == "665" and model == "58":
        if isinstance(payload.get("infDoc"), list):
            seen_keys: set[str] = set()
            deduped = []
            for item in payload["infDoc"]:
                key = _digits(item if isinstance(item, str) else str(item.get("accessKey", "")))
                if key and key not in seen_keys:
                    seen_keys.add(key)
                    deduped.append(item)
            healed_payload["infDoc"] = deduped
        alteracoes.append({"alvo": "infDoc", "antes": "duplicado", "depois": "chaves_deduplicadas", "regra_aplicada": "cStat 665 — Remover chaves duplicadas em infDoc"})
    elif cstat == "686" and model == "58":
        healed_payload["recalcular_totais_mdfe"] = True
        alteracoes.append({"alvo": "tot", "antes": "divergente", "depois": "recalculado", "regra_aplicada": "cStat 686 — Recalcular qNFe, qCTe, vCarga e qCarga"})
    elif cstat == "694":
        healed_payload["recalcular_difal_icms_uf_dest"] = True
        alteracoes.append({"alvo": "imposto/ICMSUFDest", "antes": "ausente_ou_invalido", "depois": "recalculado", "regra_aplicada": "Ajuste determinístico de grupo ICMSUFDest/DIFAL (cStat 694)"})
    elif cstat == "778":
        old_ncm = str(payload.get("ncm", payload.get("NCM", "")))
        clean_ncm = _digits(old_ncm)
        new_ncm = clean_ncm if len(clean_ncm) == 8 else "00000000"
        healed_payload["ncm"] = new_ncm
        healed_payload["NCM"] = new_ncm
        alteracoes.append({"alvo": "prod/NCM", "antes": old_ncm, "depois": new_ncm, "regra_aplicada": "Normalização de NCM inexistente/inválido (cStat 778)"})

    if not alteracoes and attempt <= max_attempts:
        llm_res = call_nvidia_auditor({"modo": "CORRECAO_TRANSMISSAO_DFE", "cStat": cstat, "xMotivo": xmotivo, "tentativa": attempt, "payload": payload})
        if isinstance(llm_res, dict) and llm_res.get("autocorrecao_executada"):
            llm_res["payload_corrigido"] = healed_payload
            return llm_res

    status = "CORRIGIDO_AUTOMATICAMENTE" if alteracoes and attempt <= max_attempts else "REQUER_INTERVENCAO_MANUAL"
    res = _base_response("CORRECAO_TRANSMISSAO_DFE", f"cStat {cstat}", escopo, falhas, alteracoes, status=status, tentativa=attempt, checklist=[f"Tentativa {attempt}/{max_attempts}"])
    res["payload_corrigido"] = healed_payload
    return res


def audit_sped(content: str, sped_type: str = "SPED_FISCAL", auto_fix: bool = True) -> dict[str, Any]:
    """Auditor & Validador PVA local na geração de arquivos SPED (EFD ICMS/IPI e EFD-Contribuições)."""
    escopo = ["SPED_CONTRIBUICOES"] if "CONTRIB" in sped_type.upper() else ["SPED_FISCAL"]
    falhas: list[dict[str, str]] = []
    alteracoes: list[dict[str, str]] = []

    raw_lines = [ln for ln in content.replace("\r\n", "\n").split("\n") if ln.strip()]
    parsed_rows: list[tuple[str, list[str]]] = []

    part_0150: set[str] = set()
    unid_0190: set[str] = set()
    item_0200: set[str] = set()
    seen_0150: set[str] = set()
    seen_0200: set[str] = set()
    ret_f200_total = 0.0
    m200_m600_total = 0.0

    last_c100_sit = None
    last_c100_own_out = False
    has_c195 = False
    has_d195 = False
    e111_codes: list[str] = []
    has_e115 = False
    has_e116 = False

    for idx, line in enumerate(raw_lines, start=1):
        if not line.startswith("|") or not line.endswith("|"):
            falhas.append({
                "codigo": "SPED_PIPE_INVALIDO",
                "localizacao": f"linha {idx}",
                "causa_raiz": "Registro não inicia e termina com '|'",
                "regra_validacao": "Estrutura de pipes PVA",
            })
            if auto_fix:
                line = f"|{line.strip('|')}|"
                alteracoes.append({"alvo": f"linha {idx}", "antes": "sem pipe", "depois": line[:40], "regra_aplicada": "Enquadramento pipe '|'"})

        parts = line.split("|")[1:-1]
        reg = parts[0] if parts else ""
        parsed_rows.append((reg, parts))

        if reg == "0150" and len(parts) > 1:
            cod = parts[1]
            if cod in seen_0150:
                falhas.append({"codigo": "BLOCO0_DUPLICIDADE_0150", "localizacao": f"linha {idx}", "causa_raiz": f"COD_PART duplicado: {cod}", "regra_validacao": "Zero duplicidade no Bloco 0"})
            seen_0150.add(cod)
            part_0150.add(cod)
        elif reg == "0190" and len(parts) > 1:
            unid_0190.add(parts[1])
        elif reg == "0200" and len(parts) > 1:
            cod = parts[1]
            if cod in seen_0200:
                falhas.append({"codigo": "BLOCO0_DUPLICIDADE_0200", "localizacao": f"linha {idx}", "causa_raiz": f"COD_ITEM duplicado: {cod}", "regra_validacao": "Zero duplicidade no Bloco 0"})
            seen_0200.add(cod)
            item_0200.add(cod)
            if len(parts) > 6 and parts[6] and unid_0190 and parts[6] not in unid_0190:
                falhas.append({"codigo": "BLOCO0_UNID_AUSENTE_0190", "localizacao": f"linha {idx}", "causa_raiz": f"UNID '{parts[6]}' ausente no 0190", "regra_validacao": "Integridade referencial Bloco 0"})
        elif reg == "C100":
            has_c195 = False
            ind_oper = parts[1] if len(parts) > 1 else ""
            ind_emit = parts[2] if len(parts) > 2 else ""
            cod_part = parts[3] if len(parts) > 3 else ""
            cod_sit = parts[5] if len(parts) > 5 else ""
            last_c100_sit = cod_sit
            last_c100_own_out = (ind_emit == "0" and ind_oper == "1")
            if cod_sit not in {"02", "04", "05"} and cod_part and part_0150 and cod_part not in part_0150:
                falhas.append({"codigo": "C100_COD_PART_AUSENTE", "localizacao": f"linha {idx}", "causa_raiz": f"COD_PART '{cod_part}' ausente no 0150", "regra_validacao": "Integridade referencial 0150"})
        elif reg == "C170":
            if last_c100_sit in {"02", "04", "05"}:
                falhas.append({"codigo": "COD_SIT_COM_FILHO_C170", "localizacao": f"linha {idx}", "causa_raiz": f"C100 com COD_SIT={last_c100_sit} não pode ter C170", "regra_validacao": "Regra canceladas/denegadas/inutilizadas"})
            if last_c100_own_out:
                falhas.append({"codigo": "C170_EMISSAO_PROPRIA_SAIDA", "localizacao": f"linha {idx}", "causa_raiz": "C170 proibido em NF-e própria de saída (IND_EMIT=0)", "regra_validacao": "Guia Prático EFD ICMS/IPI"})
            cod_item = parts[2] if len(parts) > 2 else ""
            if cod_item and item_0200 and cod_item not in item_0200:
                falhas.append({"codigo": "C170_COD_ITEM_AUSENTE", "localizacao": f"linha {idx}", "causa_raiz": f"COD_ITEM '{cod_item}' ausente no 0200", "regra_validacao": "Integridade referencial 0200"})
        elif reg == "C190" and last_c100_sit in {"02", "04", "05"}:
            falhas.append({"codigo": "COD_SIT_COM_FILHO_C190", "localizacao": f"linha {idx}", "causa_raiz": f"C100 com COD_SIT={last_c100_sit} não pode ter C190", "regra_validacao": "Regra canceladas/denegadas/inutilizadas"})
        elif reg == "C195":
            has_c195 = True
        elif reg == "C197" and not has_c195:
            falhas.append({"codigo": "C197_SEM_PAI_C195", "localizacao": f"linha {idx}", "causa_raiz": "C197 sem registro pai C195", "regra_validacao": "Hierarquia C195 -> C197"})
        elif reg == "D195":
            has_d195 = True
        elif reg == "D197" and not has_d195:
            falhas.append({"codigo": "D197_SEM_PAI_D195", "localizacao": f"linha {idx}", "causa_raiz": "D197 sem registro pai D195", "regra_validacao": "Hierarquia D195 -> D197"})
        elif reg == "E111" and len(parts) > 1:
            cod_aj = parts[1].strip()
            e111_codes.append(cod_aj)
            if len(cod_aj) != 8:
                falhas.append({"codigo": "E111_COD_AJ_INVALIDO", "localizacao": f"linha {idx}", "causa_raiz": f"COD_AJ_APUR '{cod_aj}' fora da Tabela 5.1.1 (8 caracteres)", "regra_validacao": "Tabela 5.1.1"})
        elif reg == "E115":
            has_e115 = True
        elif reg == "E116":
            has_e116 = True
        elif reg == "F200" and len(parts) > 8:
            try:
                ret_f200_total += float((parts[8] or "0").replace(",", "."))
            except ValueError:
                pass
        elif reg in {"M200", "M600"} and len(parts) > 1:
            try:
                m200_m600_total += float((parts[1] or "0").replace(",", "."))
            except ValueError:
                pass
        elif reg in {"M110", "M220", "M510", "M620"} and len(parts) > 1:
            if parts[1] not in {"0", "1"}:
                falhas.append({"codigo": f"{reg}_IND_AJ_INVALIDO", "localizacao": f"linha {idx}", "causa_raiz": f"IND_AJ '{parts[1]}' deve ser 0 ou 1", "regra_validacao": "EFD-Contribuições Tabela 4.3.8"})

    for cod_aj in e111_codes:
        if len(cod_aj) >= 4:
            d4 = cod_aj[3]
            if d4 == "4" and not has_e115:
                falhas.append({"codigo": "E111_DEDUCAO_SEM_E115", "localizacao": "Bloco E", "causa_raiz": f"Ajuste {cod_aj} (4º dígito=4) exige E115/E240", "regra_validacao": "Tabela 5.1.1 — Deduções"})
            if d4 == "5" and not has_e116:
                falhas.append({"codigo": "E111_DEBITO_ESPECIAL_SEM_E116", "localizacao": "Bloco E", "causa_raiz": f"Ajuste {cod_aj} (4º dígito=5) exige E116", "regra_validacao": "Tabela 5.1.1 — Débitos Especiais"})

    if ret_f200_total > 0 and m200_m600_total >= ret_f200_total:
        falhas.append({"codigo": "RET_DUPLICIDADE_M200_M600", "localizacao": "Bloco F / Bloco M", "causa_raiz": "Receita RET (F200) possivelmente somada na apuração comum (M200/M600)", "regra_validacao": "Segregação RET"})

    # Reconstrução automática de totalizadores (0990, C990, D990, E990, F990, H990, K990, 1990, 9900, 9999)
    sped_out = content
    if auto_fix and parsed_rows:
        # Remove filhos proibidos em COD_SIT 02/04/05 se existirem
        cleaned_rows: list[tuple[str, list[str]]] = []
        sit_cur = None
        for reg, parts in parsed_rows:
            if reg == "C100":
                sit_cur = parts[5] if len(parts) > 5 else None
                cleaned_rows.append((reg, parts))
            elif reg in {"C170", "C190"} and sit_cur in {"02", "04", "05"}:
                alteracoes.append({"alvo": reg, "antes": f"|{reg}|...", "depois": "<removido>", "regra_aplicada": f"Remoção de filho em C100 COD_SIT={sit_cur}"})
                continue
            elif reg == "9900":
                continue
            else:
                cleaned_rows.append((reg, parts))

        # Conta linhas por bloco e recalcula *990
        block_counts: dict[str, int] = {}
        for reg, _ in cleaned_rows:
            b = reg[0] if reg else "0"
            block_counts[b] = block_counts.get(b, 0) + 1

        rebuilt_lines: list[str] = []
        for reg, parts in cleaned_rows:
            if len(reg) == 4 and reg.endswith("990") and reg != "9990":
                b = reg[0]
                expected = str(block_counts.get(b, 0))
                if len(parts) < 2 or parts[1] != expected:
                    antes = parts[1] if len(parts) > 1 else ""
                    parts = [reg, expected]
                    alteracoes.append({"alvo": reg, "antes": antes, "depois": expected, "regra_aplicada": "Recálculo de encerramento de bloco"})
            rebuilt_lines.append("|" + "|".join(parts) + "|")

        # Insere 9900 atualizados antes de 9990/9999 if full EFD has 9990
        has_9990 = any(r == "9990" for r, _ in cleaned_rows)
        if has_9990:
            reg_freq: dict[str, int] = {}
            for line in rebuilt_lines:
                r = line.split("|")[1]
                reg_freq[r] = reg_freq.get(r, 0) + 1
            reg_freq["9900"] = len(reg_freq) + 1
            lines_9900 = [f"|9900|{r}|{c}|" for r, c in sorted(reg_freq.items())]
            idx_9990 = next(i for i, l in enumerate(rebuilt_lines) if l.startswith("|9990|"))
            rebuilt_lines = rebuilt_lines[:idx_9990] + lines_9900 + rebuilt_lines[idx_9990:]
            idx_9999 = next((i for i, l in enumerate(rebuilt_lines) if l.startswith("|9999|")), None)
            if idx_9999 is not None:
                rebuilt_lines[idx_9999] = f"|9999|{len(rebuilt_lines)}|"
                alteracoes.append({"alvo": "9999", "antes": "antigo", "depois": str(len(rebuilt_lines)), "regra_aplicada": "Recálculo total de linhas 9999"})
        else:
            idx_9999 = next((i for i, l in enumerate(rebuilt_lines) if l.startswith("|9999|")), None)
            if idx_9999 is not None:
                rebuilt_lines[idx_9999] = f"|9999|{len(rebuilt_lines)}|"

        sped_out = "\r\n".join(rebuilt_lines) + "\r\n"

    status = "CORRIGIDO_AUTOMATICAMENTE" if (not falhas or (auto_fix and alteracoes)) else "REQUER_INTERVENCAO_MANUAL"
    res = _base_response(
        "AUDITORIA_VALIDACAO_SPED",
        f"Validador PVA Local ({sped_type})",
        escopo,
        falhas,
        alteracoes,
        status=status,
        checklist=[
            f"Linhas analisadas: {len(raw_lines)}",
            f"Falhas detectadas: {len(falhas)}; correções aplicadas: {len(alteracoes)}",
        ],
    )
    res["sped_corrigido"] = sped_out
    return res


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Modo obrigatório: prevalidate_xml | heal_rejection | audit_sped"}))
        return 1
    mode = sys.argv[1]
    raw = sys.stdin.read().strip()
    data = json.loads(raw) if raw else {}

    if mode == "prevalidate_xml":
        result = prevalidate_xml(data.get("xml", ""), data.get("context"))
    elif mode == "heal_rejection":
        result = heal_sefaz_rejection(
            data.get("payload", {}),
            data.get("cStat", ""),
            data.get("xMotivo", ""),
            int(data.get("attempt", 1)),
        )
    elif mode == "audit_sped":
        result = audit_sped(
            data.get("content", ""),
            data.get("spedType", "SPED_FISCAL"),
            bool(data.get("autoFix", True)),
        )
    else:
        print(json.dumps({"error": f"Modo inválido: {mode}"}))
        return 1

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
