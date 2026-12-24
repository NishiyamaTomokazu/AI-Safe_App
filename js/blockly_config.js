// ==========================================
// STEP3 のブロックの定義。形は決まっていて、変えられるのは LED の色と秒数だけ
// ==========================================
Blockly.defineBlocksWithJsonArray([
    {
        "type": "cmd_start",
        "message0": "プログラムスタート",
        "nextStatement": null,
        "colour": "#ffbf00"
    },
    {
        "type": "cmd_if_else",
        "message0": "もし〜なら %1",
        "args0": [{ "type": "input_value", "name": "COND", "check": "Boolean" }],
        "message1": "YES %1",
        "args1": [{ "type": "input_statement", "name": "DO" }],
        "message2": "NO %1",
        "args2": [{ "type": "input_statement", "name": "ELSE" }],
        "previousStatement": null,
        "nextStatement": null,
        "colour": "#f5a623"
    },
    {
        "type": "cond_face",
        "message0": "本人の顔",
        "output": "Boolean",
        "colour": "#4caf50"
    },
    {
        "type": "cmd_led",
        "message0": "%1 色のLEDを %2 秒点灯する",
        "args0": [
            {
                "type": "field_dropdown",
                "name": "COLOR",
                "options": [
                    ["赤", "red"], ["緑", "green"], ["青", "blue"],
                    ["黄", "yellow"], ["紫", "purple"], ["水", "cyan"], ["白", "white"]
                ]
            },
            { "type": "field_number", "name": "TIME", "value": 1, "min": 0.25, "max": 31.75, "precision": 0.25 }
        ],
        "previousStatement": null,
        "nextStatement": null,
        "colour": 230
    }
]);

// 「プログラムスタート」->「もし 本人の顔 なら」 YES{青を1秒点灯} NO{赤を1秒点灯}
const LOCKED = { "deletable": false, "movable": false };   // 消したり動かしたりできないようにする
const defaultBlocksJsonStep3 = {
    "blocks": {
        "blocks": [
            {
                "type": "cmd_start", "x": 0, "y": 0, ...LOCKED,
                "next": {
                    "block": {
                        "type": "cmd_if_else", ...LOCKED,
                        "inputs": {
                            "COND": { "block": { "type": "cond_face", ...LOCKED } },
                            "DO": { "block": { "type": "cmd_led", "id": "led-yes", ...LOCKED, "fields": { "COLOR": "blue", "TIME": 1 } } },
                            "ELSE": { "block": { "type": "cmd_led", "id": "led-no", ...LOCKED, "fields": { "COLOR": "red", "TIME": 1 } } }
                        }
                    }
                }
            }
        ]
    }
};
