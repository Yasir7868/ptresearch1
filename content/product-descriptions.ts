/**
 * content/product-descriptions.ts — the scientific description printed on
 * each product page ("Description"), keyed by WooCommerce product id.
 *
 * WHY THIS IS HERE AND NOT IN WOOCOMMERCE. The store's short descriptions are
 * one template sentence repeated on every product ("… is a premium research
 * compound manufactured under strict quality control …"), which says nothing
 * about the compound and does not state its form. The payment processor's
 * review (2026-11-30) requires a description specific to each product: what
 * the compound is, its form and amount, and its research use — and that each
 * lyophilized product states it is supplied as a lyophilized powder for
 * laboratory research. A product without an entry here falls back to its
 * WooCommerce description.
 *
 * RULES
 *  - `{name}` is replaced with the product's display name, so a description
 *    always uses the name the site sells the product under (and the GLP coding
 *    rule in PRODUCT.md holds: no trade name is ever typed here).
 *  - The amount is NOT typed here. It is read from the catalog's sizes when
 *    the page renders, so the description can never disagree with the size
 *    being sold.
 *  - Describe the molecule and what laboratories study with it. No claims
 *    about effects in people or animals, no dosing, no outcomes.
 */

export interface ProductDescription {
  /** What the compound is. */
  what: string;
  /** What it is used for in the laboratory. */
  research: string;
  /**
   * "lyophilized" (default) prints the required form sentence. Anything else
   * is printed as written, for products that are not a lyophilized powder.
   */
  form?: "lyophilized";
}

/** The required form statement; the sizes are appended at render time. */
export const LYOPHILIZED_FORM =
  "Supplied as a lyophilized powder for laboratory research";

export const productDescriptions: Record<number, ProductDescription> = {
  // BPC-157
  654: {
    what: "{name} is a synthetic pentadecapeptide: a 15-amino-acid sequence derived from a protective protein isolated from gastric juice. It is stable in aqueous solution, which makes it practical to handle in assay work.",
    research:
      "It is used in cell-culture and biochemical studies of angiogenesis-related signaling, cell migration and nitric oxide pathways.",
  },
  // TB-500
  655: {
    what: "{name} is a synthetic form of thymosin beta-4, a 43-amino-acid peptide that binds actin monomers and regulates how the cytoskeleton is assembled.",
    research:
      "It is used in laboratory studies of actin dynamics, cell motility and the signaling that follows cytoskeletal reorganization.",
  },
  // BPC-157 + TB-500 Combo
  653: {
    what: "{name} is a two-component research blend: BPC-157, a synthetic 15-amino-acid peptide derived from a gastric protein, and TB-500, a synthetic form of the actin-binding peptide thymosin beta-4.",
    research:
      "It is used in in vitro studies where the two peptides are examined together, such as cell migration and cytoskeletal signaling assays.",
  },
  // GHK-Cu
  656: {
    what: "{name} is the copper(II) complex of the tripeptide glycyl-L-histidyl-L-lysine, a peptide first isolated from human plasma that binds copper with high affinity.",
    research:
      "It is used in laboratory studies of copper-peptide chemistry, extracellular matrix proteins and gene expression in cell culture.",
  },
  // BPC-157 / TB-500 / GHK-Cu Blend
  1849: {
    what: "{name} is a three-component research blend: BPC-157 (a synthetic 15-amino-acid peptide), TB-500 (a synthetic form of thymosin beta-4) and GHK-Cu (the copper complex of the tripeptide glycyl-L-histidyl-L-lysine).",
    research:
      "It is used in in vitro studies where the three compounds are examined together, including cell migration, extracellular matrix and copper-peptide assays.",
  },
  // KPV / BPC-157 / TB-500 / GHK-Cu Blend
  658: {
    what: "{name} is a four-component research blend: KPV (the tripeptide lysine-proline-valine, the C-terminal fragment of alpha-melanocyte-stimulating hormone), BPC-157, TB-500 (a synthetic form of thymosin beta-4) and GHK-Cu (a copper-binding tripeptide complex).",
    research:
      "It is used in in vitro studies where the four compounds are examined together, including inflammatory signaling, cell migration and extracellular matrix assays.",
  },
  // VIP
  646: {
    what: "{name} (vasoactive intestinal peptide) is a 28-amino-acid neuropeptide of the secretin/glucagon family that binds the VPAC1 and VPAC2 receptors.",
    research:
      "It is used in laboratory studies of G protein-coupled receptor signaling, cyclic AMP production and neuropeptide receptor pharmacology.",
  },
  // GLP2-TZ
  638: {
    what: "{name} is a synthetic 39-amino-acid peptide that acts as a dual agonist of the glucose-dependent insulinotropic polypeptide (GIP) receptor and the glucagon-like peptide-1 (GLP-1) receptor. A fatty-acid side chain extends its stability in assay systems.",
    research:
      "It is used in laboratory studies of incretin receptor binding, dual-agonist signaling and receptor selectivity.",
  },
  // GLP3-RT
  630: {
    what: "{name} is a synthetic peptide that acts as a triple agonist of the glucose-dependent insulinotropic polypeptide (GIP), glucagon-like peptide-1 (GLP-1) and glucagon receptors.",
    research:
      "It is used in laboratory studies of multi-receptor agonism, incretin and glucagon receptor binding, and downstream signaling.",
  },
  // GLP1-SM
  1022: {
    what: "{name} is a synthetic analog of glucagon-like peptide-1 (GLP-1) that acts as a GLP-1 receptor agonist. A fatty-acid side chain promotes albumin binding and extends its stability in assay systems.",
    research:
      "It is used in laboratory studies of GLP-1 receptor binding, receptor signaling and incretin pathway models.",
  },
  // CJC-IPAMORELIN
  651: {
    what: "{name} is a two-component research blend: CJC-1295 without DAC, a 29-amino-acid analog of growth hormone-releasing hormone (GHRH), and Ipamorelin, a synthetic pentapeptide agonist of the ghrelin receptor (GHS-R1a).",
    research:
      "It is used in laboratory studies where GHRH receptor and ghrelin receptor signaling are examined together.",
  },
  // Ipamorelin
  652: {
    what: "{name} is a synthetic pentapeptide (Aib-His-D-2-Nal-D-Phe-Lys-NH2) that acts as a selective agonist of the growth hormone secretagogue receptor, GHS-R1a, also known as the ghrelin receptor.",
    research:
      "It is used in laboratory studies of ghrelin receptor binding, receptor selectivity and secretagogue signaling.",
  },
  // Tesamorelin
  3323: {
    what: "{name} is a synthetic 44-amino-acid analog of growth hormone-releasing hormone (GHRH), modified at the N-terminus with a trans-3-hexenoyl group that increases its stability.",
    research:
      "It is used in laboratory studies of GHRH receptor binding, pituitary signaling pathways and peptide stability.",
  },
  // DSIP
  647: {
    what: "{name} (delta sleep-inducing peptide) is a nonapeptide with the sequence Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu, first isolated from cerebral venous blood in 1977.",
    research:
      "It is used in laboratory studies of neuropeptide signaling and in models of sleep regulation and stress response.",
  },
  // Selank (the store slug for this id still reads "mots-c…")
  643: {
    what: "{name} is a synthetic heptapeptide (Thr-Lys-Pro-Arg-Pro-Gly-Pro): the immunomodulatory tetrapeptide tuftsin extended with a Pro-Gly-Pro sequence that slows its breakdown.",
    research:
      "It is used in laboratory studies of neuropeptide signaling, enkephalin-degrading enzymes and gene expression in neural cell models.",
  },
  // MOTS-C
  644: {
    what: "{name} is a 16-amino-acid peptide encoded within the mitochondrial 12S rRNA gene; the name stands for mitochondrial open reading frame of the 12S rRNA type-c.",
    research:
      "It is used in laboratory studies of mitochondrial signaling, the AMPK pathway and cellular energy metabolism.",
  },
  // Semax
  642: {
    what: "{name} is a synthetic heptapeptide (Met-Glu-His-Phe-Pro-Gly-Pro) built from the 4-7 fragment of adrenocorticotropic hormone (ACTH) with a Pro-Gly-Pro extension that slows its breakdown.",
    research:
      "It is used in laboratory studies of melanocortin signaling and neurotrophin gene expression in neural cell models.",
  },
  // Glutathione
  659: {
    what: "{name} (reduced L-glutathione, GSH) is a tripeptide of glutamate, cysteine and glycine, and the most abundant low-molecular-weight thiol in cells.",
    research:
      "It is used in laboratory studies of redox chemistry, oxidative stress models and thiol-dependent enzyme assays.",
  },
  // NAD+
  648: {
    what: "{name} is the oxidized form of nicotinamide adenine dinucleotide, a coenzyme found in every living cell. It carries electrons in redox reactions and is consumed as a substrate by sirtuins and poly(ADP-ribose) polymerases.",
    research:
      "It is used in laboratory studies of cellular energy metabolism, dehydrogenase enzyme assays and NAD-dependent signaling.",
  },
  // Melanotan II
  629: {
    what: "{name} is a synthetic cyclic heptapeptide analog of alpha-melanocyte-stimulating hormone that acts as a non-selective agonist of the melanocortin receptors MC1R, MC3R, MC4R and MC5R.",
    research:
      "It is used in laboratory studies of melanocortin receptor binding, receptor selectivity and downstream signaling.",
  },
  // 5 AMINO 1MQ (not yet listed: unpriced in the store)
  6451: {
    what: "{name} (5-amino-1-methylquinolinium) is a small-molecule inhibitor of the enzyme nicotinamide N-methyltransferase (NNMT).",
    research:
      "It is used in laboratory studies of NNMT activity, the NAD salvage pathway and cellular metabolism.",
  },
};
