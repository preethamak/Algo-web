import os
import json
import base64
from algosdk import account, mnemonic
from algosdk.v2client import algod
from algosdk.transaction import ApplicationCreateTxn, StateSchema, OnComplete

# Configure testnet algod
ALGOD_ADDRESS = "https://testnet-api.algonode.cloud"
ALGOD_TOKEN = ""
algod_client = algod.AlgodClient(ALGOD_TOKEN, ALGOD_ADDRESS)

def compile_program(client, source_code):
    compile_response = client.compile(source_code.decode('utf-8'))
    return base64.b64decode(compile_response['result'])

def deploy_contract(creator_private_key, creator_address):
    print("Reading TEAL files...")
    with open("build/approval.teal", "rb") as f:
        approval_source = f.read()
    with open("build/clear.teal", "rb") as f:
        clear_source = f.read()
    
    with open("build/contract_info.json", "r") as f:
        info = json.load(f)

    print("Compiling TEAL via Algonode...")
    approval_prog = compile_program(algod_client, approval_source)
    clear_prog = compile_program(algod_client, clear_source)

    global_schema = StateSchema(info["global_schema"]["num_uints"], info["global_schema"]["num_bytes"])
    local_schema = StateSchema(info["local_schema"]["num_uints"], info["local_schema"]["num_bytes"])

    print("Fetching network params...")
    params = algod_client.suggested_params()

    print("Creating ApplicationCreateTxn...")
    txn = ApplicationCreateTxn(
        sender=creator_address,
        sp=params,
        on_complete=OnComplete.NoOpOC,
        approval_program=approval_prog,
        clear_program=clear_prog,
        global_schema=global_schema,
        local_schema=local_schema,
    )

    print("Signing transaction...")
    signed_txn = txn.sign(creator_private_key)

    print("Submitting transaction...")
    tx_id = algod_client.send_transaction(signed_txn)
    print(f"Transaction ID: {tx_id}")

    print("Waiting for confirmation...")
    try:
        confirmed_txn = algod_client.account_info(creator_address)
        # Using a simple wait
        import time
        for i in range(10):
            try:
                tx_info = algod_client.pending_transaction_info(tx_id)
                if tx_info.get("confirmed-round", 0) > 0:
                    app_id = tx_info["application-index"]
                    print(f"✅ Contract deployed successfully!")
                    print(f"✅ App ID: {app_id}")
                    return app_id
            except Exception:
                pass
            time.sleep(2)
        print("Timeout waiting for confirmation.")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    import sys
    print("=== Algorand Testnet Deployment ===")
    
    # Check for mnemonic in environment
    mnemo = os.environ.get("DEPLOY_MNEMONIC")
    
    if not mnemo:
        print("\nPlease provide an Algorand account mnemonic that has Testnet ALGO.")
        print("You can create an account and fund it at: https://bank.testnet.algorand.network/")
        try:
            mnemo = input("Enter mnemonic (25 words): ")
        except EOFError:
            print("Error: No mnemonic provided and cannot read stdin.")
            sys.exit(1)

    try:
        private_key = mnemonic.to_private_key(mnemo)
        address = account.address_from_private_key(private_key)
        print(f"\nUsing address: {address}")
        
        # Check balance
        info = algod_client.account_info(address)
        balance = info.get("amount", 0)
        print(f"Balance: {balance / 1000000} ALGO")
        
        if balance < 1000000:
            print("⚠️ Warning: Your balance is low. Deployment requires ~0.1 ALGO. You might face an error.")
            
        app_id = deploy_contract(private_key, address)
        
        if app_id:
            print("\n" + "="*50)
            print(f"Update src/lib/algod.js with:")
            print(f"  APP_ID: {app_id}")
            print("="*50)
            
    except Exception as e:
        print(f"\n❌ Error deploying contract: {e}")
