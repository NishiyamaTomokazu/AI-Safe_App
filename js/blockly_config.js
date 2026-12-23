// ==========================================
// ブロックの定義。cond_face 以外は AI-1_App と同じ
// ==========================================
Blockly.defineBlocksWithJsonArray([
    {
        "type": "cmd_start",
        "message0": "顔認証が終わったら",
        "nextStatement": null,
        "colour": "#ffbf00",
        "tooltip": "顔認証の結果が出ると、ここから始まります"
    },
    {
        "type": "cmd_if_else",
        "message0": "もし〜なら %1",
        "args0": [{ "type": "input_value", "name": "COND", "check": "Boolean" }],
        "message1": "YES %1",
        "args1": [{ "type": "input_statement", "name": "DO" }],
        "message2": "No %1",
        "args2": [{ "type": "input_statement", "name": "ELSE" }],
        "previousStatement": null,
        "nextStatement": null,
        "colour": "#e69500",
        "tooltip": "条件が真の時はYES、偽の時はNoの中のプログラムを実行します。"
    },
    {
        "type": "cond_face",
        "message0": "本人の顔",
        "output": "Boolean",
        "colour": "#4caf50",
        "tooltip": "登録した顔と同じ人だったときに真になります。"
    },
    {
        "type": "cmd_led",
        "message0": "%1 を %2 秒点灯",
        "args0": [
            {
                "type": "field_dropdown",
                "name": "COLOR",
                "options": [
                    ["🔴 赤", "red"], ["🟢 緑", "green"], ["🔵 青", "blue"],
                    ["🟡 黄色", "yellow"], ["🟣 紫", "purple"], ["🩵 水色", "cyan"],
                    ["⚪ 白", "white"], ["⚫ 消灯", "off"]
                ]
            },
            { "type": "field_number", "name": "TIME", "value": 1, "min": 0.25, "max": 31.75, "precision": 0.25 }
        ],
        "previousStatement": null,
        "nextStatement": null,
        "colour": 230
    },
    {
        "type": "cmd_loop",
        "message0": "%1 回繰り返す",
        "args0": [{ "type": "field_number", "name": "COUNT", "value": 3, "min": 1, "max": 255, "precision": 1 }],
        "message1": "%1",
        "args1": [{ "type": "input_statement", "name": "DO" }],
        "previousStatement": null,
        "nextStatement": null,
        "colour": "#145c29",
        "tooltip": "指定した回数だけ、中のプログラムを繰り返します。"
    },
    {
        "type": "cmd_sound1",
        "message0": "サウンド1",
        "previousStatement": null,
        "nextStatement": null,
        "colour": "#ab47bc",
        "tooltip": "サウンド1を鳴らします。"
    }
]);

// 初期配置: 「顔認証が終わったら」->「もし 本人の顔 なら」 YES{「緑を1秒点灯」} No{「赤を1秒点灯」}
const defaultBlocksJsonStep3 = {
    "blocks": {
        "blocks": [
            {
                "type": "cmd_start", "x": 20, "y": 20, "deletable": false, "movable": false,
                "next": {
                    "block": {
                        "type": "cmd_if_else",
                        "inputs": {
                            "COND": { "block": { "type": "cond_face" } },
                            "DO": { "block": { "type": "cmd_led", "fields": { "COLOR": "green", "TIME": 1 } } },
                            "ELSE": { "block": { "type": "cmd_led", "fields": { "COLOR": "red", "TIME": 1 } } }
                        }
                    }
                }
            }
        ]
    }
};
