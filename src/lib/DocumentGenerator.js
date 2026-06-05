import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import PptxGenJS from "pptxgenjs";
import { jsPDF } from "jspdf";

// 1. DOCX GENERATOR (For Quotes & Reports)
export const generateQuoteDocx = async (client) => {
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ text: `Commercial Quote: ${client.name}`, heading: HeadingLevel.HEADING_1 }),
        new Paragraph({ text: "Prepared by Terminus Labs", style: "italic" }),
        new Paragraph({ text: "\n" }),
        new Paragraph({ text: `Deal Value: ${client.dealValue} ${client.currency}`, bold: true }),
        new Paragraph({ text: `Status: ${client.status}` }),
      ],
    }],
  });
  
  const blob = await Packer.toBlob(doc);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${client.name}_Quote.docx`;
  a.click();
};

// 2. PPTX GENERATOR (For Pitch Decks)
export const generatePitchPptx = (client) => {
  let pres = new PptxGenJS();
  let slide = pres.addSlide();
  
  slide.background = { color: '1C2232' };
  slide.addText(`Pitch for ${client.name}`, { x: 1, y: 1, fontSize: 32, color: 'FFFFFF', bold: true });
  slide.addText(`Solving: ${client.cheatSheet?.painPoints?.join(', ') || 'Operational Bottlenecks'}`, { x: 1, y: 2, fontSize: 18, color: 'CCCCCC' });
  
  pres.writeFile({ fileName: `${client.name}_Pitch_Deck.pptx` });
};