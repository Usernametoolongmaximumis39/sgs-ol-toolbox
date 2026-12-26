// In-memory, local-only exercise. No client code, art, recordings or card data
// are embedded in the dev package or preview. Native tag/tooltip methods run on
// the cached Laya runtime with synthetic card faces and plain test textures.
import { nativeWallpaperFixture } from '../../tools/native-wallpaper-fixture.mjs';

export async function sourceScene(file) {
  const { nativeMethod } = await nativeWallpaperFixture(file);
  const use = (type, names) => names.split('|').map(name => nativeMethod(type, name)).join('\n');
  return `(() => {
    const nN = { I: () => ({ IsRogueSmallMapScene: false }) };
    const xGt = { SHA: 1, DelayJinNangIDs: [] };
    class q4i {} class Wei {} class Hei {}
    const Okt = { SIMSUN: 'SimSun' }, zOt = { GetRes: () => ({ width: 48, height: 23 }) };
    function text(parent, value, x, y, fontSize = 14, color = '#ece6d4') {
      const node = new Laya.Text();
      node.font = 'Microsoft YaHei'; node.fontSize = fontSize; node.color = color;
      node.text = value; node.pos(x,y); node.mouseEnabled = false;
      parent.addChild(node); return node;
    }
    class oei extends Laya.Sprite {
      constructor() {
        super(); this.size(48,23);
        this.background = {};
        this.textField = text(this,'',0,0);
        this.textField.align = 'center'; this.textField.valign='middle';
        this._rWidth = {}; this._rHeight = {}; this.labelScaleSize = 1;
        this.phase = 0; this._enabled = true;
        this.mouseEnabled = false;
      }
      Anchors() {}
      addDrawChildAt() {}
      shouldAddTextFieldToDraw(){return false}
      getWebHoverBrightFType(){return 0}
      syncClickDarken() {}
      syncWebHoverBright() { this.paint(); }
      get width(){return super.width}
      set width(value){super.width=value;if(this.textField)this.setLayoutChanged()}
      setLayoutChanged() { Laya.timer.callLater(this, this.paint); }
      paint() {
        if(this.destroyed)return;
        this.graphics.clear();
        this.graphics.save();
        this.graphics.alpha(this.background.alpha??1);
        this.graphics.drawRect(0,0,this.width,this.height,this.background.FType===3?'#313438':'#792e28');
        this.graphics.restore();
        this.textField.size(this.width,this.height);
      }
      ${use('oei','InitSkin|set sizeGrid|set labelColors|set strokeColors|set labelStroke|set labelFont|set labelBold|set labelSize|set label|get label|get labelWidth|set enabled|get UseColorFilter|set UseColorFilter|setStateChanged|changeState')}
    }
    class Sei extends Laya.Sprite {
      constructor(){
        super(); this.width=388;this.bg={};
        this.nameText=text(this,'',14,10,17);
        this.colorText=text(this,'',0,0);
        const field=()=>{const label=new Laya.HTMLDivElement();label.x=14;label.width=this.width-28;
          label.style.font='Microsoft YaHei'; label.style.fontSize=15;label.style.color='#ebe4cf';label.style.wordWrap=true;
          this.addChild(label);return label;};
        this.descText=field();this.operationText=field();
        this.operationText.style.color='#b8f5ed';
        this.rogueEquipTxt={visible:false};
      }
      SetActualSize(width,height){
        this.size(width,height);this.graphics.clear();
        this.graphics.drawRect(0,0,width,height,'#222629','#726148',1);
      }
      ${use('Sei','ShowToolTip|layoutUI')}
    }
    class HP extends Laya.Sprite {
      get ToolTip(){return this.toolTip}
      set ToolTip(fn){this.toolTip=fn}
      IsUseGeneralToolTip(){return false}
      addDrawChild(marker){this.addChild(marker)}
      removeDrawChild(marker){this.removeChild(marker);marker.destroy(true)}
      ${use('HP','showTipHandler|changeToolTip|get Card')}
    }
    class CardUI extends HP {
      constructor(card, flat, classic=false) {
        super(); this.theCard=card; this.tempCardTag=[]; this.size(classic?93:135,classic?130:190); this.mouseEnabled=true;
        this.isFlat=flat;
        const ui=this;
        if(flat){
          this.bmpFace={ get ToolTip(){return this.toolTip},set ToolTip(fn){this.toolTip=fn} };
          this.textureContainer={
            render:{}, drawed:true, visible:true, get renderX(){return ui.x},get renderY(){return ui.y},
            addDrawChild(button){ui.addChild(button);button.parentContainer=this},
            removeDrawChild(button){ui.removeChild(button);button.parentContainer=null;button.destroy(true)}
          };
        }
        this.graphics.drawRect(0,0,this.width-2,this.height-2,'#ede3c9','#baa582',1);
        this.graphics.drawRect(5,5,this.width-12,this.height-12,null,'#d5c3a2',1);
        if(classic){
          const ink=card.red?'#ad3830':'#22261f';
          text(this,card.rank.slice(1),7,4,16,ink);
          text(this,card.rank.slice(0,1),7,20,16,ink);
          text(this,card.CardName,26,10,15,'#312b24');
        }else{
          text(this,card.rank,8,6,18,card.red?'#ad3830':'#22261f');
          text(this,card.CardName.split('').join('\\n'),9,36,17,'#312b24');
          text(this,card.CardName,37,74,21,'#b8aa8f');
        }
        if(!card.TagArr1.length)text(this,'基本',6,this.height-20,12,'#70614b');
        this.UpdateTag(); this.changeToolTip(true);
        this.nativeTip=(flat?this.bmpFace:this).toolTip;
      }
      Clear(){this.theCard=null;this.changeToolTip(false)}
      ${use('hei','getCardTagBtn|addDrawChild|removeDrawChild|layoutTagUI|UpdateTag|resetTagSize|drawTempCardTag|AddCardTag|DelCardTag|showTipHandler')}
    }
    window.sourceHand = { text, CardUI };
  })();`;
}
